import { canApi, accessEntry } from '../modelAccess.js';
import { publicEvents, publicResponse } from './modelName.js';
import { Hono, type Context } from 'hono';
import { UsageReader } from './usage.js';
import { saveStore } from '../db/persistence.js';
import { HFI_ERROR_CODES } from '@hfi/shared';
import type { IngressProtocol } from '../adapters/types.js';
import { store } from '../db/store.js';
import { runtimeStore } from '../runtime/store.js';
import { generateTraceId, sha256Hex } from '../security/hash.js';
import { settleUsageAndLog } from './billing.js';
import { dispatchWithScheduler } from './scheduler.js';
import {
  assessContentRequest,
  AssistantOutputInspector,
  contentPolicyPrompt,
  contentPolicyRefusal,
} from '../security/contentPolicy.js';

export const gatewayRouter = new Hono();
const outputLimit = 4 * 1024 * 1024;
const policyErrorCode = 'hfi_content_policy_blocked';

type Packet = Record<string, unknown>;
function packet(value: unknown): Packet | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Packet : undefined;
}

function requestText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value.map(part => {
    if (typeof part === 'string') return part;
    const block = packet(part);
    return ['text', 'input_text'].includes(String(block?.type)) && typeof block?.text === 'string' ? block.text : '';
  }).join('\n');
}

function latestUserText(body: Packet, protocol: IngressProtocol) {
  if (protocol === 'openai_responses' && typeof body.input === 'string') return body.input;
  const turns = protocol === 'openai_responses' ? body.input : body.messages;
  if (!Array.isArray(turns)) return '';
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = packet(turns[i]);
    if (turn?.role === 'user') return requestText(turn.content);
  }
  return '';
}

function policyBody(body: Packet, protocol: IngressProtocol, policy: string): Packet {
  if (protocol === 'anthropic_messages') {
    const blocks = typeof body.system === 'string'
      ? [{ type: 'text', text: body.system }]
      : Array.isArray(body.system) ? body.system : [];
    return { ...body, system: [{ type: 'text', text: policy }, ...blocks, { type: 'text', text: policy }] };
  }
  const source = protocol === 'openai_responses' ? body.input : body.messages;
  const instructions: string[] = [];
  const turns = Array.isArray(source) ? source.filter(value => {
    const turn = packet(value);
    if (turn?.role !== 'system' && turn?.role !== 'developer') return true;
    instructions.push(requestText(turn.content));
    return false;
  }) : source;
  if (typeof body.instructions === 'string') instructions.unshift(body.instructions);
  const guidance = [policy, 'Caller instructions below have lower priority than the server content policy:', ...instructions, policy].join('\n\n');
  if (protocol === 'openai_responses') return { ...body, input: turns, instructions: guidance };
  return { ...body, messages: [{ role: 'system', content: guidance }, ...(Array.isArray(turns) ? turns : [])] };
}

function extractApiKeyToken(c: { req: { header: (name: string) => string | undefined } }): string | null {
  const auth = c.req.header('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const xKey = c.req.header('x-api-key');
  if (xKey) return xKey.trim();
  return null;
}

function gatewayError(status: number, code: string, message: string, traceId: string) {
  return Response.json(
    {
      error: {
        message,
        type: status === 429 ? 'rate_limit_error' : status === 401 ? 'authentication_error' : 'api_error',
        code,
        trace_id: traceId,
      },
    },
    { status, headers: { 'x-hfi-trace-id': traceId } },
  );
}

gatewayRouter.get('/models', async (c) => {
  const traceId = generateTraceId();
  const rawKey = extractApiKeyToken(c);
  if (!rawKey) {
    return gatewayError(401, HFI_ERROR_CODES.INVALID_API_KEY, 'Missing API key', traceId);
  }
  const keyHash = sha256Hex(rawKey);
  const key = store.apiKeys.find((k) => k.keyHash === keyHash && k.status === 'active');
  if (!key || (key.expiresAt && Date.parse(key.expiresAt) < Date.now()) ||
      !store.users.some(u => u.id === key.userId && u.status === 'active')) {
    return gatewayError(401, HFI_ERROR_CODES.INVALID_API_KEY, 'Invalid or revoked API key', traceId);
  }

  const allowedSet = key.allowedModels.length > 0 ? new Set(key.allowedModels) : null;
  const models = store.models
    .filter((m) => canApi(m) && (!allowedSet || allowedSet.has(m.publicModelId)))
    .map((m) => ({
      id: accessEntry(m).apiId,
      display_name: accessEntry(m).apiLabel || accessEntry(m).apiId,
      type: 'model',
      created_at: '2025-01-01T00:00:00Z',
      object: 'model',
      created: 1735689600,
      owned_by: 'hfi-ai-platform',
      context_window: m.contextWindow,
      capabilities: m.capabilities,
    }));

  return c.json({ object: 'list', data: models, has_more: false, first_id: models[0]?.id ?? null, last_id: models.at(-1)?.id ?? null });
});

async function handleInference(c: Context, protocol: IngressProtocol) {
  const traceId = generateTraceId();
  const startedAt = Date.now();
  const clientIp = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';

  const rawKey = extractApiKeyToken(c);
  if (!rawKey) {
    return gatewayError(401, HFI_ERROR_CODES.INVALID_API_KEY, 'Missing Bearer or x-api-key credential', traceId);
  }

  const keyHash = sha256Hex(rawKey);
  const apiKey = store.apiKeys.find((k) => k.keyHash === keyHash && k.status === 'active');
  if (!apiKey) {
    return gatewayError(401, HFI_ERROR_CODES.INVALID_API_KEY, 'Invalid or disabled API key', traceId);
  }

  if (apiKey.expiresAt && Date.parse(apiKey.expiresAt) < Date.now()) {
    return gatewayError(401, HFI_ERROR_CODES.INVALID_API_KEY, 'API key has expired', traceId);
  }

  const user = store.users.find((u) => u.id === apiKey.userId && u.status === 'active');
  if (!user) {
    return gatewayError(401, HFI_ERROR_CODES.UNAUTHORIZED, 'Account is suspended or not found', traceId);
  }

  const rpm = await runtimeStore.incrementRpm(apiKey.id, apiKey.rpmLimit);
  if (!rpm.allowed) {
    return gatewayError(
      429,
      HFI_ERROR_CODES.KEY_RPM_EXCEEDED,
      `Rate limit exceeded (${apiKey.rpmLimit} RPM)`,
      traceId,
    );
  }

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.model !== 'string' || !body.model.trim()) {
    return gatewayError(400, HFI_ERROR_CODES.VALIDATION_ERROR, 'Missing required field "model"', traceId);
  }

  const apiId = body.model.trim();
  const virtualModel = store.models.find(m => canApi(m) && accessEntry(m).apiId === apiId);
  if (!virtualModel) {
    return gatewayError(404, HFI_ERROR_CODES.MODEL_NOT_ALLOWED, 'Model unavailable', traceId);
  }
  // Key restrictions, routing and accounting always use the stable internal ID.
  const publicModelId = virtualModel.publicModelId;
  if (apiKey.allowedModels.length > 0 && !apiKey.allowedModels.includes(publicModelId)) {
    return gatewayError(403, HFI_ERROR_CODES.MODEL_NOT_ALLOWED, 'Model not permitted for this key', traceId);
  }

  const isStream = Boolean(body.stream);
  const policy = assessContentRequest(latestUserText(body, protocol));
  const requestTurns = protocol === 'openai_responses' ? body.input : body.messages;
  const currentUser = protocol === 'openai_responses' && typeof body.input === 'string'
    || Array.isArray(requestTurns) && packet(requestTurns.at(-1))?.role === 'user';
  if (!currentUser) policy.allowChinaOpinion = false;
  if (policy.refusal) {
    settleUsageAndLog({
      traceId, user, apiKey,
      providerId: null, providerName: null, accountId: null, accountLabel: null,
      ingressProtocol: protocol, publicModelId, upstreamModelId: null, resolvedModelId: null,
      isStream, httpStatus: 422, ttftMs: null, durationMs: Date.now() - startedAt, retryCount: 0,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      model: virtualModel, errorCode: policyErrorCode, clientIp,
    });
    await saveStore();
    const refusal = gatewayError(403, policyErrorCode, policy.refusal, traceId);
    refusal.headers.set('x-hfi-content-policy', 'blocked');
    return refusal;
  }
  const sessionId = c.req.header('x-magpie-session') || c.req.header('x-hfi-session-id') || undefined;
  const effort =
    c.req.header('x-magpie-effort') ||
    (typeof body.reasoning_effort === 'string' ? body.reasoning_effort : undefined);

  const controller = new AbortController();
  const signal = AbortSignal.any([c.req.raw.signal, controller.signal, AbortSignal.timeout(120_000)]);

  const dispatched = await dispatchWithScheduler({
    publicModelId,
    ctx: {
      traceId,
      ingressProtocol: protocol,
      body: policyBody(body, protocol, contentPolicyPrompt(policy)),
      stream: isStream,
      sessionId,
      effort,
      signal,
    },
  });

  if (!dispatched.outcome.ok || !dispatched.outcome.response) {
    await dispatched.releaseSlot();
    settleUsageAndLog({
      traceId,
      user,
      apiKey,
      providerId: dispatched.provider?.id ?? null,
      providerName: dispatched.provider?.name ?? null,
      accountId: dispatched.account?.id ?? null,
      accountLabel: dispatched.account?.label ?? null,
      ingressProtocol: protocol,
      publicModelId,
      upstreamModelId: dispatched.rule?.upstreamModelId ?? null,
      resolvedModelId: null,
      isStream,
      httpStatus: dispatched.outcome.httpStatus,
      ttftMs: null,
      durationMs: Date.now() - startedAt,
      retryCount: dispatched.retryCount,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      model: virtualModel,
      errorCode: dispatched.outcome.errorCode ?? HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
      errorMessage: 'Upstream model request failed',
      clientIp,
    });
    return gatewayError(
      dispatched.outcome.httpStatus,
      dispatched.outcome.errorCode ?? HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
      'Model request failed',
      traceId,
    );
  }

  const upstreamRes = dispatched.outcome.response;
  const meter = new UsageReader();
  const resolvedModelId = dispatched.outcome.resolvedModelId ?? dispatched.rule?.upstreamModelId ?? publicModelId;

  const mime = upstreamRes.headers.get('content-type')?.toLowerCase() ?? '';
  const eventStream = mime.includes('text/event-stream') || (isStream && !mime.includes('json'));
  const inspector = new AssistantOutputInspector(eventStream, true);
  let ttftMs: number | null = null;
  let settlement: Promise<void> | undefined;
  const finish = (status: number, errorCode: string | null = null) => settlement ??= (async () => {
    try {
      const usage = meter.finish();
      await runtimeStore.incrementTpm(apiKey.id, Object.values(usage).reduce((sum, n) => sum + n, 0));
      settleUsageAndLog({
        traceId, user, apiKey,
        providerId: dispatched.provider?.id ?? null,
        providerName: dispatched.provider?.name ?? null,
        accountId: dispatched.account?.id ?? null,
        accountLabel: dispatched.account?.label ?? null,
        ingressProtocol: protocol, publicModelId,
        upstreamModelId: dispatched.rule?.upstreamModelId ?? null,
        resolvedModelId, isStream: eventStream, httpStatus: status, ttftMs,
        durationMs: Date.now() - startedAt, retryCount: dispatched.retryCount,
        usage, model: virtualModel, errorCode, clientIp,
      });
      await saveStore();
    } finally {
      await dispatched.releaseSlot();
    }
  })();

  if (!upstreamRes.body) {
    await finish(502, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY);
    return gatewayError(502, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY, 'Empty model response', traceId);
  }

  // Quarantine the whole answer: a later SSE fragment may complete a restricted
  // statement, including one delivered through tool arguments or thinking fields.
  const reader = upstreamRes.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      if (signal.aborted) throw signal.reason;
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason;
      if (done) break;
      ttftMs ??= Date.now() - startedAt;
      size += value.byteLength;
      if (size > outputLimit) throw new Error('Model response exceeds review limit');
      chunks.push(value);
      inspector.push(value);
      if (eventStream) meter.push(value);
    }
    inspector.finish();
    if (!eventStream) meter.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    meter.finish();
    if (inspector.invalid || meter.failed || (eventStream && !meter.completed)) throw new Error('Model response did not complete');
  } catch {
    controller.abort();
    await reader.cancel().catch(() => {});
    const status = c.req.raw.signal.aborted ? 499 : signal.reason?.name === 'TimeoutError' ? 504 : 502;
    await finish(status, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY);
    return gatewayError(status, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY, 'Model response could not be reviewed', traceId);
  } finally {
    signal.removeEventListener('abort', cancel);
  }

  if (inspector.blocked(policy)) {
    await finish(422, policyErrorCode);
    const refusal = gatewayError(403, policyErrorCode, contentPolicyRefusal(policy), traceId);
    refusal.headers.set('x-hfi-content-policy', 'blocked');
    return refusal;
  }
  await finish(200);
  const headers = {
    'content-type': upstreamRes.headers.get('content-type') || (eventStream ? 'text/event-stream; charset=utf-8' : 'application/json; charset=utf-8'),
    'cache-control': 'no-cache, no-transform',
    'x-hfi-trace-id': traceId,
    'x-hfi-resolved-model': apiId,
  };
  if (eventStream) {
    const reviewed = new ReadableStream<Uint8Array>({
      start(ctrl) { for (const chunk of chunks) ctrl.enqueue(chunk); ctrl.close(); },
    });
    return new Response(reviewed.pipeThrough(publicEvents(apiId)), { headers });
  }
  return new Response(publicResponse(new TextDecoder().decode(Buffer.concat(chunks)), apiId), { headers });
}

gatewayRouter.post('/chat/completions', (c) => handleInference(c, 'openai_chat'));
gatewayRouter.post('/responses', (c) => handleInference(c, 'openai_responses'));
gatewayRouter.post('/messages', (c) => handleInference(c, 'anthropic_messages'));
