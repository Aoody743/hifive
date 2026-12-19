import { useEffect, useRef, useState } from 'react';
import type { ActivityAttempt, PublicActivity } from '@hfi/shared';
import { ApiClientError, apiRequest } from './api';
import { activityDraftKey, activityGaps, normalizeGapAnswer, responseSignature, restoreActivityDraft } from './activities';
import { navigateActivity } from './router';

type SaveState = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';
interface Session {
  userId: string;
  active: boolean;
  attempt: ActivityAttempt | null;
  answers: Record<string, string>;
  committed: string;
  writeUncertain: boolean;
  conflicted: boolean;
  locked: boolean;
  discarded: boolean;
  queue: Promise<void>;
  debounce?: ReturnType<typeof setTimeout>;
}

export function useActivitySession(activityId: string, attemptId: string | undefined, userId: string, en: boolean,
  navigateAttempt: (activityId: string, attemptId: string) => void = navigateActivity) {
  const [data, setData] = useState<PublicActivity>();
  const [attempt, setAttempt] = useState<ActivityAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [reloadVersion, setReloadVersion] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  const isCurrent = (session: Session) => session.active && sessionRef.current === session;

  function cacheDraft(session: Session) {
    const current = session.attempt;
    if (!current || session.discarded) return;
    try {
      const key = activityDraftKey(session.userId, current.id);
      if (!session.writeUncertain && responseSignature(session.answers) === responseSignature(current.responses)) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ baseVersion: current.version, responses: session.answers }));
    } catch { /* Saving to the server remains available when browser storage is disabled. */ }
  }

  function adopt(session: Session, current: ActivityAttempt | null, loaded: PublicActivity, recover: boolean) {
    let draft = current?.responses ?? {};
    let conflict = false;
    if (current) {
      try {
        const key = activityDraftKey(session.userId, current.id);
        const cached = recover ? restoreActivityDraft(sessionStorage.getItem(key), current, loaded.spec.passage) : null;
        if (cached) { draft = cached.responses; conflict = cached.conflict; }
        else sessionStorage.removeItem(key);
      } catch { /* A corrupt or unavailable cache does not replace server answers. */ }
    }
    session.attempt = current;
    session.answers = { ...draft };
    session.committed = responseSignature(current?.responses ?? {});
    session.writeUncertain = false;
    session.conflicted = conflict;
    setAttempt(current);
    setAnswers(session.answers);
    setSaveState(conflict ? 'conflict' : responseSignature(draft) === session.committed ? 'saved' : 'pending');
    if (conflict) setError(en ? 'This attempt changed elsewhere. Your local draft is shown; reload to use the saved version.'
      : '这份练习已在其他页面更新。当前显示本地草稿，请重新载入已保存版本。');
  }

  useEffect(() => {
    const controller = new AbortController();
    const session: Session = { userId, active: true, attempt: null, answers: {}, committed: responseSignature({}), writeUncertain: false, conflicted: false, locked: false, discarded: false, queue: Promise.resolve() };
    sessionRef.current = session;
    setLoading(true);
    setBusy(false);
    setError('');
    setData(undefined);
    setAttempt(null);
    setAnswers({});
    void (async () => {
      try {
        const loaded = await apiRequest<PublicActivity>(`/api/v1/activities/${encodeURIComponent(activityId)}`, { signal: controller.signal });
        let current = loaded.data.latestAttempt;
        if (attemptId) {
          const restored = await apiRequest<ActivityAttempt>(`/api/v1/activity-attempts/${encodeURIComponent(attemptId)}`, { signal: controller.signal });
          if (restored.data.activityId !== activityId) throw new Error(en ? 'This attempt does not belong to this activity.' : '答题记录与练习不匹配。');
          current = restored.data;
        }
        if (!isCurrent(session)) return;
        setData(loaded.data);
        adopt(session, current, loaded.data, true);
        if (!session.conflicted && responseSignature(session.answers) !== session.committed) {
          session.debounce = setTimeout(() => { void flush().catch(() => {}); }, 300);
        }
      } catch (cause) {
        if (isCurrent(session)) setError(cause instanceof Error ? cause.message : en ? 'Could not open the activity.' : '无法打开练习。');
      } finally { if (isCurrent(session)) setLoading(false); }
    })();
    return () => {
      if (session.attempt && (session.writeUncertain || responseSignature(session.answers) !== session.committed) && !session.conflicted) void flush().catch(() => {});
      session.active = false;
      controller.abort();
      if (session.debounce) clearTimeout(session.debounce);
    };
  }, [activityId, attemptId, userId, reloadVersion]);

  function saveError(session: Session, cause: unknown) {
    const conflict = cause instanceof ApiClientError && cause.status === 409;
    session.conflicted ||= conflict;
    if (isCurrent(session)) {
      setSaveState(session.conflicted ? 'conflict' : 'error');
      setError(session.conflicted
        ? en ? 'This attempt changed in another tab. Reload to continue.' : '这份练习已在其他页面更新，请重新载入后继续。'
        : en ? 'Answers are not synced. Keep this page open, reconnect and retry saving.' : '答案尚未同步，请保持此页并恢复网络后重试保存。');
    }
  }

  function flush() {
    const session = sessionRef.current;
    if (!session) return Promise.resolve();
    if (session.debounce) { clearTimeout(session.debounce); session.debounce = undefined; }
    const request = session.queue.catch(() => {}).then(async () => {
      const current = session.attempt;
      if (!current || current.status !== 'in_progress' || session.discarded) return;
      if (session.conflicted) throw new Error(en ? 'Reload this attempt before continuing.' : '请重新载入答题记录后继续。');
      if (!session.writeUncertain && responseSignature(session.answers) === session.committed) return;
      const responses = { ...session.answers };
      session.writeUncertain = true;
      cacheDraft(session);
      if (isCurrent(session)) setSaveState('saving');
      try {
        const saved = await apiRequest<ActivityAttempt>(`/api/v1/activity-attempts/${encodeURIComponent(current.id)}/responses`, {
          method: 'PATCH', keepalive: true, body: JSON.stringify({ responses, expectedVersion: current.version }),
        });
        session.attempt = saved.data;
        session.committed = responseSignature(saved.data.responses);
        session.writeUncertain = false;
        cacheDraft(session);
        if (isCurrent(session)) {
          setAttempt(saved.data);
          setError('');
          setSaveState(responseSignature(session.answers) === session.committed ? 'saved' : 'pending');
        }
      } catch (cause) {
        cacheDraft(session);
        saveError(session, cause);
        throw cause;
      }
    });
    session.queue = request;
    return request;
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const session = sessionRef.current;
      if (session && (session.writeUncertain || responseSignature(session.answers) !== session.committed)) { event.preventDefault(); event.returnValue = ''; }
    };
    const saveOnHide = () => { if (document.visibilityState === 'hidden') void flush().catch(() => {}); };
    const retry = () => { void flush().catch(() => {}); };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', saveOnHide);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', saveOnHide);
    };
  }, [activityId, attemptId, userId, en]);

  function changeAnswer(gapId: string, value: string) {
    const session = sessionRef.current;
    const gap = data && activityGaps(data.spec.passage).find(item => item.id === gapId);
    if (!session?.attempt || session.attempt.status !== 'in_progress' || session.conflicted || session.locked || !gap) return;
    session.answers = { ...session.answers, [gapId]: normalizeGapAnswer(value, gap.missingLength) };
    setAnswers(session.answers);
    cacheDraft(session);
    setError('');
    setSaveState(!session.writeUncertain && responseSignature(session.answers) === session.committed ? 'saved' : 'pending');
    if (session.debounce) clearTimeout(session.debounce);
    session.debounce = setTimeout(() => { void flush().catch(() => {}); }, 300);
  }

  async function start(restart = false) {
    const session = sessionRef.current;
    if (!session || session.locked || !data) return;
    session.locked = true;
    setBusy(true);
    setError('');
    try {
      const created = await apiRequest<ActivityAttempt>(`/api/v1/activities/${encodeURIComponent(activityId)}/attempts`, {
        method: 'POST', body: JSON.stringify({ restart }),
      });
      if (!isCurrent(session)) return;
      adopt(session, created.data, data, false);
      navigateAttempt(activityId, created.data.id);
    } catch (cause) {
      if (isCurrent(session)) setError(cause instanceof Error ? cause.message : en ? 'Could not start the activity.' : '无法开始练习。');
    } finally {
      session.locked = false;
      if (isCurrent(session)) setBusy(false);
    }
  }

  async function submit() {
    const session = sessionRef.current;
    if (!session?.attempt || session.locked || session.conflicted || !data) return;
    session.locked = true;
    setBusy(true);
    setError('');
    try {
      await flush();
      const current = session.attempt;
      if (!current || !isCurrent(session)) return;
      const saved = await apiRequest<ActivityAttempt>(`/api/v1/activity-attempts/${encodeURIComponent(current.id)}/submit`, {
        method: 'POST', body: JSON.stringify({ expectedVersion: current.version }),
      });
      if (!isCurrent(session)) return;
      adopt(session, saved.data, data, false);
      navigateAttempt(activityId, saved.data.id);
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 409) saveError(session, cause);
      else if (isCurrent(session) && !session.conflicted) setError(en ? 'Could not submit. Your answers are kept; reconnect and retry.' : '提交未完成，答案已保留，请恢复网络后重试。');
    } finally {
      session.locked = false;
      if (isCurrent(session)) setBusy(false);
    }
  }

  function reload(discard = false) {
    const session = sessionRef.current;
    if (discard && session?.attempt) {
      // Discard is a confirmed action, not a one-shot effect flag that a replay can consume.
      session.discarded = true;
      session.locked = true;
      if (session.debounce) { clearTimeout(session.debounce); session.debounce = undefined; }
      try { sessionStorage.removeItem(activityDraftKey(session.userId, session.attempt.id)); } catch { /* An unavailable cache cannot be restored either. */ }
    }
    setReloadVersion(value => value + 1);
  }

  return { data, attempt, answers, error, loading, busy, saveState, changeAnswer, flush, start, submit, reload };
}
