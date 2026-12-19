import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  HFI_ERROR_CODES, activityGenerateSchema, activityResponsesSchema, activitySubmitSchema,
  type ActivityAttempt, type ActivitySegment,
} from '@hfi/shared';
import { courseContext, courseFor } from './coursePresets.js';
import { canChat } from '../modelAccess.js';
import { saveStore } from '../db/persistence.js';
import { store, type ActivityRecord, type ActivityAttemptRecord } from '../db/store.js';
import { dispatchWithScheduler, type DispatchedAttempt } from '../gateway/scheduler.js';
import { UsageReader } from '../gateway/usage.js';
import { settleUsageAndLog } from '../gateway/billing.js';
import { generateTraceId } from '../security/hash.js';
import { assessContentRequest, contentPolicyPrompt, inspectAssistantText } from '../security/contentPolicy.js';
import { clientIpOf, jsonErr, jsonOk, requireAuth, type AuthContextVariables } from './middleware.js';

export const activitiesRouter = new Hono<{ Variables: AuthContextVariables }>();
for (const path of ['/activities/*', '/activity-attempts/*']) {
  activitiesRouter.use(path, async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
}

const gapPattern = /\[([A-Za-z]{1,16})\|([A-Za-z]{1,8})\]/g;
const generatedCtestSchema = z.object({
  title: z.string().trim().min(1).max(100),
  topic: z.string().trim().min(1).max(100),
  difficulty: z.string().trim().min(1).max(40),
  passage: z.string().min(1).max(10000),
  explanations: z.array(z.string().trim().min(8).max(320)).length(10),
});

class ActivityGenerationError extends Error {}

function normalizeAnswer(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase('en-US').replace(/[^a-z]/g, '');
}

function parseModelText(raw: string) {
  let packet: any;
  try { packet = JSON.parse(raw); } catch { throw new ActivityGenerationError('模型返回了无效 JSON'); }
  if (!packet || packet.error || ['failed', 'incomplete'].includes(packet.status)
    || ['length', 'content_filter'].includes(packet.choices?.[0]?.finish_reason)
    || ['max_tokens', 'refusal'].includes(packet.stop_reason)) {
    throw new ActivityGenerationError('模型未完整生成题目，请重试');
  }
  const choice = packet.choices?.[0]?.message?.content;
  if (typeof choice === 'string') return choice;
  if (Array.isArray(choice)) return choice.map((part: unknown) => {
    const item = part as { text?: unknown };
    return typeof item?.text === 'string' ? item.text : '';
  }).join('');
  if (typeof packet.output_text === 'string') return packet.output_text;
  const message = packet.output?.find((item: any) => item.type === 'message');
  if (Array.isArray(message?.content)) return message.content.map((part: any) => part.text ?? '').join('');
  if (Array.isArray(packet.content)) return packet.content.map((part: any) => part.text ?? '').join('');
  throw new ActivityGenerationError('模型未返回题目内容');
}

async function readBodyLimited(response: Response, maxBytes = 4 * 1024 * 1024) {
  if (!response.body) throw new ActivityGenerationError('练习生成服务未返回内容');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ActivityGenerationError('练习生成内容超出大小限制，请重试');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(body);
}

function parseGenerated(raw: string, courseId: string, model: string): ActivityRecord {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let packet: unknown;
  try { packet = JSON.parse(cleaned); } catch { throw new ActivityGenerationError('模型返回了无效题目 JSON'); }
  const parsed = generatedCtestSchema.safeParse(packet);
  if (!parsed.success) throw new ActivityGenerationError('题目结构不完整');
  const value = parsed.data;
  const matches = [...value.passage.matchAll(gapPattern)];
  if (matches.length !== 10 || /[\[\]|]/.test(value.passage.replace(gapPattern, ''))) {
    throw new ActivityGenerationError('题目需要恰好包含 10 个有效缺词');
  }

  const passage: ActivitySegment[] = [];
  const answerKey: ActivityRecord['answerKey'] = [];
  const gapOffsets: number[] = [];
  const targets = new Set<string>();
  let plain = '';
  let cursor = 0;
  for (const [index, match] of matches.entries()) {
    const at = match.index!;
    const before = value.passage.slice(cursor, at);
    const after = value.passage[at + match[0].length] ?? '';
    if (/[\p{L}\p{N}_'\u2019-]/u.test(value.passage[at - 1] ?? '') || /[\p{L}\p{N}_'\u2019-]/u.test(after)) {
      throw new ActivityGenerationError('缺词标记必须覆盖一个完整单词');
    }
    passage.push({ type: 'text', value: before });
    const prefix = match[1];
    const suffix = match[2];
    passage.push({ type: 'gap', id: `gap-${index + 1}`, prefix, missingLength: suffix.length });
    answerKey.push({ gapId: `gap-${index + 1}`, answer: suffix, acceptedAnswers: [suffix], explanation: value.explanations[index] });
    plain += before;
    gapOffsets.push(plain.length);
    plain += prefix + suffix;
    targets.add((prefix + suffix).toLowerCase());
    cursor = at + match[0].length;
  }
  passage.push({ type: 'text', value: value.passage.slice(cursor) });
  plain += value.passage.slice(cursor);
  const sentences = [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(plain)]
    .filter(item => /[A-Za-z]/.test(item.segment));
  if (sentences.length < 3 || !/^[A-Z]/.test(plain.trim())
    || sentences.some(item => !/[.!?]["')\]]*\s*$/.test(item.segment))) {
    throw new ActivityGenerationError('短文需有完整首句、主体和结尾句');
  }
  const words = [...plain.matchAll(/[A-Za-z]+(?:['\u2019-][A-Za-z]+)*/g)];
  if (words.length < 65 || words.length > 130) throw new ActivityGenerationError('短文长度超出练习范围');
  const gapWords = gapOffsets.map(offset => words.findIndex(word => word.index === offset));
  const secondSentence = sentences[1];
  const secondSentenceWords = words.filter(word => word.index! >= secondSentence.index
    && word.index! < secondSentence.index + secondSentence.segment.length);
  if (gapOffsets[0] !== secondSentenceWords[1]?.index) {
    throw new ActivityGenerationError('第一个缺词应从第二句的第二个词开始');
  }
  if (gapOffsets.some(offset => offset < secondSentence.index || offset >= sentences.at(-1)!.index)) {
    throw new ActivityGenerationError('首句和结尾句不能包含缺词');
  }
  for (let i = 0; i < gapWords.length; i++) {
    if (gapWords[i] < 0 || (i > 0 && gapWords[i] - gapWords[i - 1] < 2)) {
      throw new ActivityGenerationError('缺词之间至少需要一个完整词');
    }
  }
  if (targets.size !== matches.length) throw new ActivityGenerationError('缺词应使用不同的目标单词');
  const grade = courseId === 'y9-general-english' ? 'Y9' : 'Y10';
  return {
    id: crypto.randomUUID(), userId: '', courseId, grade, type: 'toefl.complete_the_words',
    title: value.title.trim().slice(0, 100), topic: value.topic.trim().slice(0, 100),
    difficulty: value.difficulty.trim().slice(0, 40), passage, answerKey, model,
    createdAt: new Date().toISOString(),
  };
}

function publicAttempt(attempt: ActivityAttemptRecord | undefined): ActivityAttempt | null {
  if (!attempt) return null;
  return {
    id: attempt.id, activityId: attempt.activityId, status: attempt.status,
    responses: { ...attempt.responses }, version: attempt.version,
    startedAt: attempt.startedAt, updatedAt: attempt.updatedAt,
    ...(attempt.status === 'submitted' && attempt.result ? { result: attempt.result } : {}),
  };
}

function findOwnedActivity(activityId: string, userId: string) {
  return store.activities.find(item => item.id === activityId && item.userId === userId);
}

function findOwnedAttempt(attemptId: string, userId: string) {
  return store.activityAttempts.find(item => item.id === attemptId && item.userId === userId);
}

function publicActivity(activity: ActivityRecord, userId: string) {
  const latestAttempt = store.activityAttempts.filter(item => item.activityId === activity.id && item.userId === userId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return {
    activity: {
      id: activity.id, courseId: activity.courseId, grade: activity.grade, type: activity.type,
      title: activity.title, topic: activity.topic, difficulty: activity.difficulty, createdAt: activity.createdAt,
    },
    spec: { passage: activity.passage, timeLimitSeconds: null },
    latestAttempt: publicAttempt(latestAttempt),
  };
}

activitiesRouter.post('/activities/generate', requireAuth, async c => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = activityGenerateSchema.safeParse(body);
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? '请求格式不正确');
  const requestPolicy = assessContentRequest(`${parsed.data.prompt}\n${parsed.data.courseId}\nTOEFL Complete the Words practice`);
  if (requestPolicy.refusal) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, requestPolicy.refusal);
  const virtualModel = store.models.find(item => item.publicModelId === parsed.data.model && canChat(item));
  if (!virtualModel) return jsonErr(c, 404, HFI_ERROR_CODES.MODEL_NOT_ALLOWED, '虚拟模型不存在或已停用');
  const entry = courseFor(parsed.data.courseId);
  if (!entry) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '课程不存在');
  const { course } = entry;
  const { guidance, references } = courseContext(entry, 'en');
  const prompt = `Create one original TOEFL-style Complete the Words C-Test practice for ${course.en}.\nStudent request: ${parsed.data.prompt}\n\nReturn only JSON with exactly these fields: title, topic, difficulty, passage, explanations. Passage must be a 65-130 word, three-or-more-sentence academic paragraph. Keep the first and final sentence complete. Begin deletions at the second word of sentence two and leave at least one complete word between deletions. Mark exactly ten distinct target words as [visible-prefix|missing-letters], covering each entire target word, with alphabetic letters only and 1-8 missing letters. The visible prefix plus missing letters must reconstruct a grammatical, unambiguous word in context. explanations must be an array of exactly ten short English explanations in gap order. Use age-appropriate vocabulary, original noncontroversial subject matter, no markdown fences, and no claims of official TOEFL scoring.`;
  const policyPrompt = contentPolicyPrompt(requestPolicy);
  const messages = [
    { role: 'system', content: policyPrompt },
    { role: 'system', content: guidance },
    { role: 'system', content: 'You create educational practice materials. Return valid JSON only; do not expose hidden answer keys outside the requested structure.' },
    { role: 'user', content: references + prompt },
    { role: 'system', content: policyPrompt },
  ];
  const traceId = generateTraceId();
  const startedAt = Date.now();
  let dispatched: DispatchedAttempt | undefined;
  const meter = new UsageReader();
  let status = 502;
  let errorCode: string | null = HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY;
  let ttftMs: number | null = null;
  try {
    dispatched = await dispatchWithScheduler({
      publicModelId: parsed.data.model,
      ctx: {
        traceId, ingressProtocol: 'playground',
        body: { model: parsed.data.model, messages, reasoning_effort: parsed.data.reasoningEffort, stream: false },
        stream: false, signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(120_000)]),
      },
    });
    if (!dispatched.outcome.ok || !dispatched.outcome.response) {
      status = dispatched.outcome.httpStatus;
      errorCode = dispatched.outcome.errorCode ?? HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY;
      return jsonErr(c, status, errorCode, '练习生成服务暂不可用，请稍后重试');
    }
    const rawResponse = await readBodyLimited(dispatched.outcome.response);
    ttftMs = Date.now() - startedAt;
    meter.parse(rawResponse);
    if (inspectAssistantText(rawResponse, requestPolicy)) {
      status = 400;
      errorCode = 'hfi_content_policy_blocked';
      return jsonErr(c, status, errorCode, '生成内容不符合内容要求，请换一个练习主题。');
    }
    const modelText = parseModelText(rawResponse);
    if (inspectAssistantText(modelText, requestPolicy)) {
      status = 400;
      errorCode = 'hfi_content_policy_blocked';
      return jsonErr(c, status, errorCode, '生成内容不符合内容要求，请换一个练习主题。');
    }
    const activity = parseGenerated(modelText, parsed.data.courseId, parsed.data.model);
    activity.userId = user.id;
    store.activities.unshift(activity);
    await saveStore();
    status = 200;
    errorCode = null;
    return jsonOk(c, { activity: publicActivity(activity, user.id).activity });
  } catch (error) {
    status = c.req.raw.signal.aborted ? 499 : 502;
    errorCode = status === 499 ? 'hfi_client_disconnected' : HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY;
    return jsonErr(c, status, errorCode,
      error instanceof ActivityGenerationError ? error.message : '练习生成失败，请重试');
  } finally {
    try {
      settleUsageAndLog({
        traceId, user,
        providerId: dispatched?.provider?.id ?? null, providerName: dispatched?.provider?.name ?? null,
        accountId: dispatched?.account?.id ?? null, accountLabel: dispatched?.account?.label ?? null,
        ingressProtocol: 'playground', publicModelId: virtualModel.publicModelId,
        upstreamModelId: dispatched?.rule?.upstreamModelId ?? null,
        resolvedModelId: dispatched?.outcome.resolvedModelId ?? null,
        isStream: false, httpStatus: status, ttftMs, durationMs: Date.now() - startedAt,
        retryCount: dispatched?.retryCount ?? 0, usage: meter.finish(), model: virtualModel,
        clientIp: clientIpOf(c), errorCode,
      });
      await saveStore();
    } finally {
      await dispatched?.releaseSlot();
    }
  }
});

activitiesRouter.get('/activities/:activityId', requireAuth, c => {
  const activity = findOwnedActivity(c.req.param('activityId') ?? '', c.get('user').id);
  if (!activity) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '练习不存在或无权访问');
  return jsonOk(c, publicActivity(activity, c.get('user').id));
});

activitiesRouter.post('/activities/:activityId/attempts', requireAuth, async c => {
  const user = c.get('user');
  const activity = findOwnedActivity(c.req.param('activityId') ?? '', user.id);
  if (!activity) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '练习不存在或无权访问');
  const body = await c.req.json().catch(() => ({}));
  if (body?.restart !== true) {
    const existing = store.activityAttempts.find(item => item.activityId === activity.id && item.userId === user.id && item.status === 'in_progress');
    if (existing) return jsonOk(c, publicAttempt(existing));
  }
  const now = new Date().toISOString();
  const attempt: ActivityAttemptRecord = {
    id: crypto.randomUUID(), userId: user.id, activityId: activity.id,
    status: 'in_progress', responses: {}, version: 0, startedAt: now, updatedAt: now,
  };
  store.activityAttempts.unshift(attempt);
  const created = publicAttempt(attempt);
  await saveStore();
  return jsonOk(c, created, undefined, 201);
});

activitiesRouter.get('/activity-attempts/:attemptId', requireAuth, c => {
  const attempt = findOwnedAttempt(c.req.param('attemptId') ?? '', c.get('user').id);
  if (!attempt) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '答题记录不存在或无权访问');
  return jsonOk(c, publicAttempt(attempt));
});

activitiesRouter.patch('/activity-attempts/:attemptId/responses', requireAuth, async c => {
  const user = c.get('user');
  const attempt = findOwnedAttempt(c.req.param('attemptId') ?? '', user.id);
  if (!attempt) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '答题记录不存在或无权访问');
  const body = await c.req.json().catch(() => null);
  const parsed = activityResponsesSchema.safeParse(body);
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '答案格式不正确');
  const activity = findOwnedActivity(attempt.activityId, user.id);
  if (!activity) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '练习不存在或无权访问');
  for (const [gapId, value] of Object.entries(parsed.data.responses)) {
    const gap = activity.passage.find((part): part is Extract<ActivitySegment, { type: 'gap' }> => part.type === 'gap' && part.id === gapId);
    if (!gap || value.length > gap.missingLength) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '答案与题目不匹配');
  }
  if (attempt.status !== 'in_progress') return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '练习已提交，不能再修改');
  if (parsed.data.expectedVersion !== attempt.version) return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '答案已在其他页面更新，请重新载入');
  // Keep the comparison and mutation synchronous so concurrent saves cannot both win.
  attempt.responses = { ...parsed.data.responses };
  attempt.version++;
  attempt.updatedAt = new Date().toISOString();
  const saved = publicAttempt(attempt);
  await saveStore();
  return jsonOk(c, saved);
});

activitiesRouter.post('/activity-attempts/:attemptId/submit', requireAuth, async c => {
  const user = c.get('user');
  const attempt = findOwnedAttempt(c.req.param('attemptId') ?? '', user.id);
  if (!attempt) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '答题记录不存在或无权访问');
  const body = await c.req.json().catch(() => null);
  const parsed = activitySubmitSchema.safeParse(body);
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '提交格式不正确');
  if (attempt.status === 'submitted' && attempt.result) return jsonOk(c, publicAttempt(attempt));
  if (attempt.status !== 'in_progress' || parsed.data.expectedVersion !== attempt.version) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '答案已在其他页面更新，请重新载入');
  }
  const activity = findOwnedActivity(attempt.activityId, user.id);
  if (!activity) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '练习不存在或无权访问');
  const items = activity.answerKey.map(answer => {
    const response = attempt.responses[answer.gapId] ?? '';
    const correct = answer.acceptedAnswers.some(value => normalizeAnswer(value) === normalizeAnswer(response));
    const prefix = activity.passage.find((part): part is Extract<ActivitySegment, { type: 'gap' }> => part.type === 'gap' && part.id === answer.gapId)?.prefix ?? '';
    return { gapId: answer.gapId, response, correct, answer: `${prefix}${answer.answer}`, explanation: answer.explanation };
  });
  const submittedAt = new Date().toISOString();
  attempt.status = 'submitted';
  attempt.version++;
  attempt.updatedAt = submittedAt;
  attempt.result = { correct: items.filter(item => item.correct).length, total: items.length, items, submittedAt };
  await saveStore();
  return jsonOk(c, publicAttempt(attempt));
});
