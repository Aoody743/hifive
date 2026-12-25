import { apiOrigin } from '../lib/apiOrigin.ts';
import { t, useLanguage } from '@/lib/locale';
import { PlatformSelect } from '@/components/ui/PlatformSelect';
import { HandStatus } from '@/components/ui/HandStatus';
import { AnswerMarkdown, QuestionText } from '@/components/ui/AnswerMarkdown';
import '@/components/ui/chat-bubbles.css';
import './study.css';
import { CUSTOM_PROMPT_LIMIT, usePreferences } from '@/lib/preferences';
import {
  ArrowUp02Icon, Calendar03Icon, Cancel01Icon, File01Icon, LanguageCircleIcon, Mail01Icon,
  Attachment01Icon, SentIcon, SlidersHorizontalIcon, StopIcon, PlusIcon, Share08Icon, Copy01Icon, Tick02Icon,
} from '@hugeicons/core-free-icons';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { StudyNote } from './NotesPage';
import { ChatNoteFile, NoteEditor } from './ChatNoteFile';
import { ActivityFileCard } from '@/components/activities/ActivityFileCard';
import type { ActivitySummary } from '@hfi/shared';
import { chatFile, chatRequestMessage, fileGuidance, markdownName, markdownSource, parseNote, requestedDocumentFormat } from '@/lib/chatNote';
import { figureGuidance, figureSnapshot, type FigureSpec } from '@/lib/chatFigure';
import { parseScene, parseWidget } from '@/lib/scene';
import { answerParts } from '@/lib/chatDiagram';
import { byId, courseName } from '@/components/ui/CourseSelect';
import { CourseMark } from '@/components/ui/CourseMark';
import { StudyTools } from '@/components/ui/StudyTools';
import { knownCourse, lastCourse, rememberCourse } from '@/lib/courseMemory';
import { toast } from '@/components/liquid-glass/glass-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { acceptedTextFiles, readTextAttachment, type TextAttachment } from '@/lib/chatAttachment';
import { defaultChat, availableTiers, ReplyTierSlider, type CatalogModel, type ReplyTier } from '@/components/ui/ReplyTierSlider';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassButton, GlassLayer } from '@/components/liquid-glass';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import {
  GlassCarousel, GlassCarouselSlides, GlassCarouselItem, GlassCarouselNext, GlassCarouselPrevious,
} from '@/components/liquid-glass/glass-carousel';
import { PlatformInput } from '@/components/ui/PlatformInput';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { useAuthStore } from '@/lib/auth';
import { apiRequest, getStoredToken, tokenMatchesAccount } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { summarizeChat } from '@/lib/chatTitle';
import { readChatReply, type ReplyNotice } from '@/lib/chatReply';
import { splitSources } from '@/lib/chatSources';
import { displayReply } from '@/lib/chatDecision';
import { activityCourseFor } from '@/lib/activityIntent';
import type { useChatHistory, Chat, ChatMsg } from '@/lib/chatHistory';

// Match the standalone diagrams accepted by chatDiagram. Keep diagnostics unchanged.
const courseHintGuidance = `Course tutoring: use the conversation so far to decide how much help to give on the current problem.
If the student explicitly wants the answer or a full solution (e.g. “直接给答案”, “给我完整解法”, “show me the solution”), answer immediately, even on the first turn. Respect answer-only requests. If they say they really cannot do it, remain stuck after a hint, or have tried without success, give the complete solution with clear reasoning. Never require another attempt. If they specifically ask for just a hint, honor that instead.
Otherwise, for a new study question, give one short, concrete clue and invite a specific next step. Stop there. Do not reveal the result, full reasoning or interpretation, including in a diagram, file or suggested follow-up. For example, point to a factor that simplifies under differentiation or two contrasting words in a passage. On an attempt, respond to their actual reasoning and confirm correct work. Avoid repeating hints.
Apply this to learning questions only. Fulfill requests for notes, translations, summaries, practice materials and other deliverables directly.`;

const diagramGuidance = `Respect requests for text only. Check values against the explanation. For static illustrations outside the interactive formats, label axes, units and key points without overlap. Use a standalone <svg viewBox="0 0 400 280"> with a short <title>, basic shapes and text at least 17 units high, high contrast on white, and explicit hex colors. Leave SVG unfenced in ordinary chat replies. No CSS, scripts, external resources or entities.`;

function CopyMessage({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const en = useLanguage() === 'en';
  const label = copied ? en ? 'Copied' : '已复制' : en ? 'Copy' : '复制';
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <button type="button" className="shell-icon message-copy" title={label} aria-label={label}
    onClick={async () => {
      try { await navigator.clipboard.writeText(text); setCopied(true); }
      catch { toast({ title: en ? 'Could not copy. Check clipboard permission.' : '复制失败，请检查剪贴板权限。' }); }
    }}><HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={17} aria-hidden /></button>;
}

function AssistantReply({ content, streaming, share }: {
  content: string; streaming: boolean; share?: (body: string) => void;
}) {
  const changes = useRef(new Map<number, FigureSpec>());
  const en = useLanguage() === 'en';
  const shareLabel = en ? 'Share as document' : '分享为文档';
  const { body, sources } = splitSources(content, streaming);
  const reply = displayReply(body, streaming);
  return <>
    {typeof reply === 'string' ? (reply ? <AnswerMarkdown streaming={streaming} text={reply}
      onFigureChange={value => { changes.current = value; }} /> : (streaming && !sources.length && <HandStatus>{t('正在思考…')}</HandStatus>)) : <>
      {reply.lead && <AnswerMarkdown streaming={streaming} text={reply.lead} />}
      <div className={reply.lead ? 'mt-3' : undefined}>
        <p className="font-medium">{reply.question}</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-muted-foreground">
          {reply.options.map((option, index) => <li key={index}>{option}</li>)}
        </ul>
      </div>
    </>}
    {!!sources.length && <ul aria-label={t('参考来源')} className="mt-3 space-y-1 text-sm text-muted-foreground">
      {sources.map(({ label, href }, index) => <li key={index}>{index + 1}. {href
        ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{label}</a>
        : label}</li>)}
    </ul>}
    {!streaming && content && <div className="reply-actions"><CopyMessage text={content} />
    {share && typeof reply === 'string' && reply && <button type="button" className="reply-share shell-icon"
      title={shareLabel} aria-label={shareLabel} aria-haspopup="dialog" onClick={() => share(figureSnapshot(reply, changes.current))}>
      <HugeiconsIcon icon={Share08Icon} size={17} aria-hidden />
    </button>}</div>}
  </>;
}

function noticeText(kind: ReplyNotice) {
  if (kind === 'truncated') return t('回复达到长度上限，可以发“继续”接着看。');
  if (kind === 'tool') return t('这条回复需要调用工具，当前对话未执行。');
  if (kind === 'filtered') return t('上游服务限制了这条回复。');
  return t('没有可显示的文字，请尝试要求文字回复。');
}

function fitPrompt(input: HTMLTextAreaElement) {
  if (!input.clientWidth) return;
  const previousScroll = input.scrollTop;
  input.style.height = '';
  if (!input.value || input.scrollHeight <= input.clientHeight + 1) return;
  input.style.height = input.scrollHeight + 'px';
  input.scrollTop = previousScroll;
}

function newSessionId() {
  return `pg_${crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
}

function withQuestion(draft: string, question?: string) {
  if (!question || draft.includes(question)) return draft;
  return draft ? `${draft}\n${question}` : question;
}

function recoverChatFiles(messages: ChatMsg[], courseId: string) {
  let requested: ReturnType<typeof requestedDocumentFormat>;
  let previous: ReturnType<typeof requestedDocumentFormat>;
  return messages.map(message => {
    if (message.role === 'user') {
      requested = requestedDocumentFormat(message.content);
      return message;
    }
    if (message.notice) return message;
    if (message.note) {
      previous = message.note.format ?? 'md';
      return message;
    }
    const doc = chatFile(message.content, false, !!requested) ?? (requested ? parseNote(message.content) : undefined);
    if (!doc || typeof doc === 'string') return message;
    const format = requested ?? doc.format ?? previous;
    previous = format;
    return { ...message, content: doc.body,
      note: { title: doc.title, courseId, ...(format ? { format } : {}) } };
  });
}

export type ChatHandle = {
  openNote: (note: StudyNote) => boolean;
  openChat: (courseId: string, chat?: Chat, question?: string) => boolean;
  openActivityReview: (courseId: string, question: string) => boolean;
};

export function PlaygroundPage({ active, diagnostics, ref, onSession, history }: {
  active: boolean; diagnostics: boolean; ref?: Ref<ChatHandle>;
  history: ReturnType<typeof useChatHistory>;
  onSession?: (value: { id: string; courseId: string; busy: boolean; resumable: boolean }) => void;
}) {
  const { user } = useAuthStore();
  const english = useLanguage() === 'en';
  const { grade, program, bubbles, customPrompt, advanced, modelControl, hintsFirst } = usePreferences();
  const [chatModel, setChatModel] = useState('');
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [theme] = useTheme();
  const [tier, setTier] = useState<ReplyTier>('balanced');
  const [model, setModel] = useState('hfi-smart');
  const [effort, setEffort] = useState<'low' | 'medium' | 'high'>('medium');
  const [streamPreference, setStream] = useState(true);
  const [stickySession, setStickySession] = useState(true);
  const [showSystem, setShowSystem] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [activityReviewDraft, setActivityReviewDraft] = useState(false);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const [sessionId, setSessionId] = useState(newSessionId);
  const student = diagnostics ? undefined : user?.id;
  const [courseId, setCourseId] = useState(() => lastCourse(student, grade === 'Y10' ? program : ''));
  const [selectionFailed, setSelectionFailed] = useState(false);
  const [attachment, setAttachment] = useState<TextAttachment>();
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [writingFile, setWritingFile] = useState(false);
  const [editing, setEditing] = useState<ChatMsg>();
  const editingOriginal = useRef<ChatMsg | undefined>(undefined);
  const messageOriginals = useRef(new Map<string, ChatMsg>());
  const drafts = useRef(new Map<string, { prompt: string; attachment?: TextAttachment }>());
  const draftKey = messages.length || activityReviewDraft ? sessionId : `new:${courseId}`;
  const resumable = !!(messages.length || prompt || attachment || reading || running);
  useEffect(() => {
    onSession?.({ id: sessionId, courseId, busy: running || reading, resumable });
  }, [sessionId, courseId, running, reading, resumable, onSession]);

  function practice(question: string) {
    setPrompt(current => withQuestion(current, question));
    requestAnimationFrame(() => composer.current?.focus());
  }

  function openEditor(message: ChatMsg) {
    editingOriginal.current = messageOriginals.current.get(message.id)
      ?? messages.find(saved => saved.id === message.id) ?? message;
    setEditing(message);
  }

  async function attach(file: File) {
    setError('');
    setReading(true);
    try {
      setAttachment(await readTextAttachment(file));
      composer.current?.focus();
    } catch (err) {
      setError(err instanceof Error && err.constructor === Error ? err.message : t('无法读取文件，请重新选择。'));
    } finally {
      setReading(false);
    }
  }

  useLayoutEffect(() => {
    if (active && !diagnostics && composer.current) fitPrompt(composer.current);
  }, [active, diagnostics, prompt]);

  useLayoutEffect(() => {
    const input = composer.current;
    if (!active || !input || diagnostics) return;
    let width = -1;
    const resize = () => {
      const available = input.clientWidth;
      if (available === width) return;
      width = available;
      fitPrompt(input);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(input);
    const fontsReady = () => fitPrompt(input);
    document.fonts.addEventListener('loadingdone', fontsReady);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fontsReady);
    };
  }, [active, diagnostics]);

  function selectChat(chat?: Chat, nextCourse = chat ? knownCourse(chat.courseId) : courseId, question?: string) {
    if (running || reading) return;
    const id = chat?.id ?? newSessionId();
    drafts.current.set(draftKey, { prompt, attachment });
    const draft = drafts.current.get(chat?.id ?? `new:${nextCourse}`);
    if (student) {
      setCourseId(nextCourse);
      setSelectionFailed(!rememberCourse(student, nextCourse));
    }
    setSessionId(id);
    setActivityReviewDraft(false);
    messageOriginals.current = new Map(chat?.messages.map(message => [message.id, message]) ?? []);
    setMessages(chat ? diagnostics ? chat.messages : recoverChatFiles(chat.messages, nextCourse) : []);
    setPrompt(withQuestion(draft?.prompt ?? '', question));
    setAttachment(draft?.attachment);
    setEditing(undefined);
    setError('');
    // Wait for the modal to release focus and the new chat to become visible.
    requestAnimationFrame(() => composer.current?.focus());
  }

  useImperativeHandle(ref, () => ({
    openActivityReview(id, question) {
      if (running || reading) {
        toast({ title: t('请等当前回复或文件读取完成后再试。') });
        return false;
      }
      selectChat(undefined, knownCourse(id));
      setActivityReviewDraft(true);
      setPrompt(question);
      setAttachment(undefined);
      return true;
    },
    openChat(id, chat, question) {
      if (running || reading) {
        toast({ title: t('请等当前回复或文件读取完成后再试。') });
        return false;
      }
      selectChat(chat, knownCourse(id), question);
      return true;
    },
    openNote(note) {
      if (running || reading) {
        toast({ title: t('请等当前回复或文件读取完成后再试。') });
        return false;
      }
      const nextCourse = knownCourse(note.courseId);
      const key = `new:${nextCourse}`;
      const draft = draftKey === key ? { prompt, attachment } : drafts.current.get(key);
      if ((draft?.prompt || draft?.attachment) && !window.confirm(t('用这篇笔记开启新对话？当前未发送的草稿将被替换。'))) return false;
      selectChat(undefined, nextCourse);
      setPrompt('');
      setAttachment(note.file ? { name: note.file.name, text: note.body } : { name: markdownName(note.title), text: markdownSource(note) });
      return true;
    },
  }));

  const catalogQuery = useQuery({
    queryKey: ['models-catalog'],
    enabled: active,
    queryFn: () => apiRequest<CatalogModel[]>('/api/v1/models/catalog'),
  });

  const models = catalogQuery.data?.data ?? [];
  const tiers = availableTiers(models);
  const chatModels = models.filter(m => m.enabled && m.advanced !== false && m.capabilities.includes('chat'));
  const direct = advanced && chatModels.length > 0 && (modelControl === 'model' || !tiers.length);
  const standard = defaultChat(models);
  const picked = direct && (chatModels.find(m => m.publicModelId === chatModel) ?? chatModels.find(m => m.chatDefault) ?? chatModels[0]);
  const choice = picked ? { id: 'balanced' as const, model: picked, effort: picked.capabilities.includes('reasoning') ? 'medium' as const : 'off' as const }
    : advanced && tiers.length ? tiers.find(item => item.id === tier) ?? tiers[0] : standard;
  const selected = diagnostics
    ? (models.find(item => item.publicModelId === model) ?? models[0])?.publicModelId
    : choice?.model.publicModelId;
  const stream = diagnostics ? streamPreference : choice?.model.capabilities.includes('streaming') ?? false;

  useEffect(() => {
    const list = transcript.current;
    if (active && list) list.scrollTop = list.scrollHeight;
  }, [messages, active]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const handleSend = async () => {
    const text = prompt.trim();
    if ((!text && !attachment) || running || reading || catalogQuery.isPending) return;
    if (!selected) return setError(t("暂时没有可用的助手，请稍后再试。"));
    setError('');

    // Keep the diagnostics prompt separate. Personal instructions travel only
    // on the current authenticated chat request, never in transcript/history.
    const personal = customPrompt.slice(0, CUSTOM_PROMPT_LIMIT).trim();
    const requestedFormat = diagnostics ? undefined : requestedDocumentFormat(text);
    const mathGuidance = String.raw`Write math in LaTeX with \(...\) inline and \[...\] for displayed equations, outside code fences and SVG. Use proper fractions, exponents and integral bounds. Keep currency as plain text.`;
    const instructions = diagnostics ? systemPrompt.trim() : [
      diagramGuidance, mathGuidance, personal, figureGuidance, fileGuidance,
      requestedFormat && `For this reply, create the requested ${requestedFormat.toUpperCase()} document using <hifi-file format="${requestedFormat}">. HiFive generates the real downloadable file and preview.`,
      courseId && hintsFirst && courseHintGuidance,
    ].filter(Boolean).join('\n\n');
    const token = getStoredToken();
    if (!diagnostics && !tokenMatchesAccount(token, student)) {
      return setError(t("登录已过期，请重新登录。"));
    }

    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: 'user', content: text, attachment };
    const activityCourseId = !diagnostics && !attachment && !activityReviewDraft ? activityCourseFor(text, courseId) : undefined;
    const assistantId = `a_${Date.now()}`;
    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }]);
    setPrompt('');
    setAttachment(undefined);
    setRunning(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const startedAt = Date.now();
    let ttft: number | null = null;

    const payloadMessages = [
      ...(instructions ? [{ role: 'system' as const, content: instructions }] : []),
      ...[...messages, userMsg].map(chatRequestMessage),
    ];

    try {
      let reply = '';
      let answer: ChatMsg;
      if (activityCourseId) {
        const generated = await apiRequest<{ activity: ActivitySummary }>('/api/v1/activities/generate', {
          method: 'POST',
          body: JSON.stringify({ model: selected, courseId: activityCourseId, prompt: text, reasoningEffort: choice?.effort }),
          signal: ctrl.signal,
        });
        const activity = generated.data.activity;
        reply = english ? 'I created your TOEFL-style Complete the Words practice.' : '已生成一份 TOEFL 风格的补全单词练习。';
        answer = { id: assistantId, role: 'assistant', content: reply, activity };
      } else {
      const res = await fetch(apiOrigin + '/api/v1/playground/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          model: selected,
          courseId: !diagnostics && courseId ? courseId : undefined,
          courseLanguage: !diagnostics && courseId ? (english ? 'en' : 'zh') : undefined,
          messages: payloadMessages,
          reasoningEffort: diagnostics ? effort : choice?.effort,
          stream,
          sessionId: stickySession ? sessionId : undefined,
        }),
        signal: ctrl.signal,
      });

      const traceId = res.headers.get('x-hfi-trace-id') || '';
      const resolvedModel = res.headers.get('x-hfi-resolved-model') || selected;

      if (!res.ok) {
        throw new Error(res.status === 401 ? t("登录已过期，请重新登录。") :
          res.status === 429 ? t("现在使用的人较多，请稍后再试。") : t("暂时无法回复，请稍后再试。"));
      }

      const streamed = res.headers.get('content-type')?.toLowerCase().includes('text/event-stream');
      let notice: ReplyNotice | undefined;
      reply = await readChatReply(res, ctrl.signal, content => {
        const pending = !diagnostics && chatFile(content, true, !!requestedFormat) === 'pending';
        setWritingFile(pending);
        if (pending) return;
        ttft ??= Date.now() - startedAt;
        const meta = traceId + ' · ' + resolvedModel + ' · ' + (streamed ? 'TTFT ' : '') + ttft + 'ms';
        setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, content, meta } : m));
      }, reason => { notice = reason; });
      if (!reply) throw new Error(notice ? noticeText(notice) : t("没有收到回复，请再试一次。"));
      const file = diagnostics ? undefined : chatFile(reply, false, !!requestedFormat);
      if (typeof file === 'string') throw new Error(english
        ? 'Could not create a complete file. Try again.' : '未生成完整的文件，请重试。');
      const doc = file ?? (requestedFormat ? parseNote(reply) : undefined);
      if (doc && notice) throw new Error(english
        ? 'Could not create a complete file. Try again.' : '未生成完整的文件，请重试。');
      const previousDocument = [...messages].reverse().find(message => message.role === 'assistant' && (message.copy || message.note));
      const format = requestedFormat ?? doc?.format ?? previousDocument?.copy?.format ?? previousDocument?.note?.format;
      answer = { id: assistantId, role: 'assistant', content: doc?.body ?? reply, notice,
        note: doc && { title: doc.title, courseId, ...(format ? { format } : {}) } };
      }
      messageOriginals.current.set(answer.id, answer);
      setActivityReviewDraft(false);
      setMessages(prev => prev.map(m => m.id === assistantId ? { ...m, ...answer } : m));
      if (!diagnostics && !ctrl.signal.aborted) {
        const existing = history.chats.find(c => c.id === sessionId);
        drafts.current.delete(draftKey);
        const saved = await history.saveTurn({
          id: sessionId,
          courseId: activityCourseId || courseId || existing?.courseId,
          title: existing?.title ?? Array.from((answer.activity?.title || answer.note?.title || text || attachment?.name || '').replace(/\s+/g, ' ')).slice(0, 38).join(''),
          pinned: existing?.pinned ?? false,
          updated: Date.now(),
          messages: [...messages, userMsg, answer],
        }, messages.at(-1)?.id);
        if (saved === 'saved' && !messages.length && !answer.note && !answer.activity && !answer.notice) {
          void summarizeChat(selected, token, text, reply).then(title => {
            if (title) void history.saveSummary(sessionId, title);
          });
        }
        if (saved === 'conflict') setError(english
          ? 'This chat changed in another tab. This reply was not saved. Reopen the chat from history.'
          : '这段对话已在其他页面更改，本次回复未保存。请从对话记录重新打开。');
        else if (saved === 'failed') setError(english
          ? 'Could not save this chat in this browser. Keep this page open and try again.'
          : '当前浏览器未能保存这段对话，请保留页面后重试。');
      }
    } catch (err) {
      setMessages(messages);
      setPrompt(prompt);
      setAttachment(attachment);
      setError(ctrl.signal.aborted ? t("已停止回复") :
        err instanceof Error ? err.message : t("连接中断，请检查网络后重试。"));
    } finally {
      setRunning(false);
      setWritingFile(false);
      abortRef.current = null;
      if (!ctrl.signal.aborted) {
        void qc.invalidateQueries({ queryKey: ['request-logs'] });
        void qc.invalidateQueries({ queryKey: ['stats-overview'] });
      }
    }
  };

  const empty = !messages.length;
  const course = byId.get(courseId);
  const example = course?.example[english ? 'en' : 'zh'].question;
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className={`min-h-0 min-w-0 flex-1 ${diagnostics ? '' : 'chat-stage study-workspace'}`}>
    <section className={`flex h-full flex-col gap-4 ${diagnostics ? `mx-auto max-w-[var(--composer-width)] ${empty ? 'justify-center [@media(min-height:680px)]:pb-[8dvh]' : ''}` : empty ? 'study-start' : 'study-chat'}`}>
      {!diagnostics && empty && <h1 className="study-heading" data-glass-skip="">
        {course ? <CourseMark course={course} size={32} /> : <HfiLogo variant="mark" size="lg" />}
        {course ? courseName(courseId) : t('今天想聊点什么？')}
      </h1>}
      {empty ? diagnostics && (
        <div data-glass-skip="" className="chat-greeting flex flex-col items-center gap-4 pb-3">
          <HfiLogo variant="mark" size="lg" className="!size-14" />
          <h1 className="text-title font-semibold">{t('今天想聊点什么？')}</h1>
        </div>
      ) : (
        <>
          {diagnostics && <GlassButton className="self-end bg-stage text-foreground" material="tinted" disabled={running}
            icon={<HugeiconsIcon icon={PlusIcon} />}
            onClick={() => selectChat()}>{t("新对话")}</GlassButton>}
          <div ref={transcript} role="log" aria-label={t("当前对话")} data-glass-skip="" className={`chat-transcript min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-4 ${diagnostics ? 'space-y-6' : ''}`}>
            <div className={diagnostics ? 'contents' : 'mx-auto flex max-w-[var(--composer-width)] flex-col gap-6'}>
            {messages.map(m => (
              <div key={m.id} className={`message-row ${m.role === 'user' ? 'user-row' : ''}`}>
              <div className={`message-body w-fit whitespace-pre-wrap text-body wrap-anywhere ${
                m.note || m.activity ? 'chat-note-message' : bubbles && !diagnostics
                  ? (m.role === 'user' ? 'chat-bubble chat-bubble-user' : 'chat-bubble chat-bubble-assistant')
                  : (m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl bg-stage px-4 py-2' : 'max-w-full')}`}>
                {m.attachment && <span className="flex items-center gap-2 text-sm"><HugeiconsIcon icon={File01Icon} size={16} className="shrink-0" /><bdi>{m.attachment.name}</bdi></span>}
                {m.activity ? <ActivityFileCard activity={m.activity} sourceChatId={sessionId} disabled={running} />
                  : m.note ? <ChatNoteFile note={{ title: m.note.title, body: m.content, format: m.note.format }} publishedId={m.note.publishedId}
                  disabled={running} open={() => openEditor(m)} />
                  : writingFile && m === messages.at(-1) ? <HandStatus drawing>
                    {english ? 'Creating file…' : '正在生成文件…'}
                  </HandStatus> : m.role === 'assistant'
                  ? <AssistantReply content={m.content} streaming={running && m === messages.at(-1)}
                    share={diagnostics || running || m.notice || m.copy ? undefined : body => {
                      const figure = answerParts(body).find(part=>part.kind==='interactive');
                      const scene = figure && (parseWidget(figure.text) ?? parseScene(figure.text));
                      const doc = parseNote(body) ?? { title: scene?.tab || scene?.title.slice(0,80) || courseName(courseId) || (english ? 'Study notes' : '学习笔记'), body };
                      openEditor({ ...m, copy: { ...doc, courseId } });
                    }} />
                  : diagnostics ? m.content : <QuestionText text={m.content} />}
                {m.copy && <div className="chat-note-message mt-3">
                  <ChatNoteFile note={m.copy} publishedId={m.copy.publishedId} disabled={running} open={() => openEditor(m)} />
                </div>}
                {m.role === 'assistant' && m.notice && <p className="mt-2 text-sm text-muted-foreground">{noticeText(m.notice)}</p>}
                {diagnostics && m.meta && <div className="mt-2 font-mono text-xs text-muted-foreground">{m.meta}</div>}
              </div>
              {(m.role === 'user' || m.note) && <div className="reply-actions">
                <CopyMessage text={m.note ? markdownSource({ title: m.note.title, body: m.content }) : m.content || m.attachment?.text || ''} />
              </div>}
              </div>
            ))}
            </div>
          </div>
        </>
      )}
      <div className={diagnostics ? 'contents' : 'composer-row mx-auto w-full max-w-[var(--composer-width)]'}>
      <div data-glass-host=""
        className={`chat-composer relative isolate rounded-[28px] border border-border bg-surface shadow-sm focus-within:border-[var(--border-strong)] ${diagnostics ? 'p-3' : 'demo-composer study-composer'}`}>
        <GlassLayer material="tinted" swell={false} pull={false}
          optics={{ shadow: 0, light: 0.72, bevel: 0.62, reflection: 0.65 }} />
        {attachment && <div className="composer-file" role="status">
          <HugeiconsIcon icon={File01Icon} size={16} className="shrink-0" />
          <bdi className="truncate" title={attachment.name}>{attachment.name}</bdi>
          <GlassButton size="sm" material="tinted" className="w-8 !px-0" aria-label={t('移除附件 {0}', attachment.name)}
            onClick={() => { setAttachment(undefined); composer.current?.focus(); }}>
            <HugeiconsIcon icon={Cancel01Icon} />
          </GlassButton>
        </div>}
        <textarea ref={composer} rows={diagnostics ? 2 : 1} aria-label={t("你的问题")}
          placeholder={t(diagnostics ? "想问什么？" : "问问 HiFive")} value={prompt}
          readOnly={running} onChange={e => setPrompt(e.target.value)}
          className="block max-h-[30dvh] min-w-0 w-full resize-none bg-transparent px-3 py-2 text-base outline-none placeholder:text-muted-foreground [field-sizing:content]"
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey &&
                (e.ctrlKey || e.metaKey || window.matchMedia('(pointer:fine)').matches)) {
              e.preventDefault();
              void handleSend();
            }
          }} />
        {!diagnostics && <>
          <input ref={picker} type="file" className="hidden" accept={acceptedTextFiles} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void attach(file);
          }} />
          <GlassButton className="composer-quiet composer-add w-10 !px-0" material="tinted"
            disabled={running || reading || !!attachment} aria-label={t('添加文件')}
            title={english ? 'Attach PDF, DOCX, TXT, MD, CSV or JSON' : '添加 PDF、DOCX、TXT、MD、CSV 或 JSON 文件'}
            onClick={() => picker.current?.click()}><HugeiconsIcon icon={Attachment01Icon} className="!size-5" /></GlassButton>
          {active && courseId && <StudyTools courseId={courseId} busy={running || reading} ongoing={!empty}
            choose={id => selectChat(undefined, id)} newChat={() => selectChat()} practice={practice} />}
        </>}
        <div className={diagnostics ? 'mt-3 flex items-center gap-2' : 'composer-actions flex items-center gap-1'}>
          {diagnostics ? (
            <>
              {selected ? (
                <GlassCarousel aria-label={t('选择模型')} className="model-picker" slideSize={models.length > 1 ? 'calc(100cqw - 80px)' : '100cqw'}
                  page={models.findIndex(m => m.publicModelId === selected) + 1}
                  onPageChange={page => { if (models[page - 1]) setModel(models[page - 1].publicModelId); }}>
                  {models.length > 1 && <GlassCarouselPrevious aria-label={t('上一个模型')} title={t('上一个模型')} />}
                  <GlassCarouselSlides fade={false} className="min-w-0 flex-1" contentClassName="!gap-2 !px-0">
                    {models.map(m => {
                      const label = m.displayName || m.publicModelId;
                      return <GlassCarouselItem key={m.publicModelId}>
                        <span title={label} className="block truncate text-center text-sm font-semibold leading-10">{label}</span>
                      </GlassCarouselItem>;
                    })}
                  </GlassCarouselSlides>
                  {models.length > 1 && <GlassCarouselNext aria-label={t('下一个模型')} title={t('下一个模型')} />}
                </GlassCarousel>
              ) : <span className="text-sm text-muted-foreground">{t('暂无模型')}</span>}
              <GlassButton material="tinted" className="ml-auto w-10 bg-stage !px-0" disabled={running}
                aria-label={t('回答偏好')} title={t('回答偏好')} aria-expanded={showSystem}
                onClick={() => setShowSystem(!showSystem)}><HugeiconsIcon icon={SlidersHorizontalIcon} /></GlassButton>
            </>
          ) : choice && (!advanced || !chatModels.length) ? null : choice && direct ? (
            <PlatformSelect<string> label={english ? 'Model' : '选择模型'} value={choice.model.publicModelId}
              change={setChatModel} disabled={running}
              options={chatModels.map(m => ({ value: m.publicModelId, label: m.displayName || m.publicModelId }))} />
          ) : choice ? (
            <ReplyTierSlider choices={tiers} selected={choice} onChange={setTier} disabled={running} />
          ) : catalogQuery.isPending ? (
            <span role="status" className="px-2 text-sm text-muted-foreground">{t('正在加载…')}</span>
          ) : (
            <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <span role="status">{t('暂无可用档位')}</span>
              <GlassButton size="sm" className="bg-stage" disabled={catalogQuery.isFetching}
                onClick={() => void catalogQuery.refetch()}>{t('重试')}</GlassButton>
            </div>
          )}
          <GlassButton material="tinted" className={`bg-primary text-white ${diagnostics ? 'max-sm:w-10 max-sm:!px-0' : 'study-send w-10 !px-0'}`}
            disabled={!running && (!selected || reading || (!prompt.trim() && !attachment))}
            aria-label={running ? t('停止') : t('发送')}
            icon={<HugeiconsIcon icon={running ? StopIcon : diagnostics ? SentIcon : ArrowUp02Icon} className={diagnostics ? '' : '!size-5'} />}
            onClick={() => running ? abortRef.current?.abort() : void handleSend()}>
            {diagnostics && <span className="hidden sm:inline">{running ? t("停止") : t("发送")}</span>}
          </GlassButton>
        </div>
        {diagnostics && showSystem && <div className="mt-3 flex max-h-[26dvh] flex-col gap-3 overflow-y-auto overscroll-contain px-2 py-2">
          <PlatformTabs aria-label={t("思考时间")} value={effort} onValueChange={setEffort} options={[
            {value:'low', label:t("快速")}, {value:'medium', label:t("适中")}, {value:'high', label:t("深入思考")},
          ]} />
          <PlatformInput className="w-full" aria-label={t("回答要求")} placeholder={t("例如：请用简单的中文回答")} value={systemPrompt} onValueChange={setSystemPrompt} clearLabel={t("清空")} />
          <Switch theme={theme} color="#3291FF" label={t("边写边显示")} checked={stream} onChange={setStream} />
          {diagnostics && <Switch theme={theme} color="#3291FF" label={t("优先使用同一条线路")} checked={stickySession} onChange={setStickySession} />}
        </div>}
      </div>
      </div>
      {!diagnostics && empty && example && !prompt && !attachment && <button className="starter-question"
        onClick={() => practice(example)}>{example}<HugeiconsIcon icon={ArrowUp02Icon} size={16} /></button>}
      {attachment && !error && <p className="text-center text-caption text-muted-foreground">{t('文件内容将随消息一起发送，并保存在本地对话中。')}</p>}
      {error && <p role="alert" className="text-center text-sm text-[var(--status-err)]">{error}</p>}
      {!diagnostics && history.failed && <p role="alert" className="text-center text-sm text-[var(--status-err)]">{t('此浏览器无法保存对话记录。')}</p>}
      {selectionFailed && <p role="alert" className="text-center text-sm text-[var(--status-err)]">{english ? 'Could not remember the selected course.' : '当前浏览器无法保存所选课程。'}</p>}
      {diagnostics && empty && !showSystem && (
        <div className="chat-suggestions flex flex-wrap justify-center gap-2">
          {[t("帮我写一封请假邮件"), t("安排周末计划"), t("陪我练英语")].map((q,i) =>
            <GlassButton key={q} material="tinted" className="bg-stage text-foreground"
              icon={<HugeiconsIcon icon={[Mail01Icon,Calendar03Icon,LanguageCircleIcon][i]} />}
              onClick={() => { setPrompt(q); composer.current?.focus(); }}>{q}</GlassButton>)}
        </div>
      )}
    </section>
    {active && editing && (editing.note || editing.copy) && student && <NoteEditor userId={student}
      initial={editing.copy ?? { ...editing.note!, body: editing.content }}
      close={() => setEditing(undefined)} save={async ({ body, ...note }) => {
        const original = editingOriginal.current!;
        const next = editing.copy ? { ...editing, copy: { ...note, body } } : { ...editing, content: body, note };
        const result = await history.saveNote(sessionId, original, next);
        if (result === 'saved') messageOriginals.current.set(next.id, next);
        setMessages(prev => prev.map(m => m.id === next.id ? next : m));
        if (result !== 'saved') toast({ title: english
          ? 'This edit was not saved to history. Download the file to keep it.'
          : '修改未能存入对话记录，请下载文件留存。' });
        setEditing(undefined);
      }} />}
      </div>
    </div>
  );
}
