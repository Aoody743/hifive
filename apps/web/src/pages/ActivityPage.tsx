import { useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  AiChat02Icon, AlertCircleIcon, ArrowLeft02Icon, CheckmarkCircle02Icon, Clock01Icon, FilePlayIcon, Loading03Icon, RefreshIcon,
} from '@hugeicons/core-free-icons';
import type { ActivityAttempt, PublicActivity } from '@hfi/shared';
import { useAuthStore } from '@/lib/auth';
import { activityElapsed, activityGaps } from '@/lib/activities';
import { useActivitySession } from '@/lib/useActivitySession';
import { useLanguage } from '@/lib/locale';
import { navigate } from '@/lib/router';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { CompleteTheWords, type CompleteTheWordsHandle } from '@/components/activities/toefl/CompleteTheWords';
import './activity.css';

export interface ActivityPageProps {
  activityId: string;
  attemptId?: string;
  userId?: string;
  onBack?: () => void;
  onExplain?: (data: PublicActivity, attempt: ActivityAttempt) => void;
  onAttemptNavigate?: (activityId: string, attemptId: string) => void;
}

export function ActivityPage({ activityId, attemptId, userId, onBack, onExplain, onAttemptNavigate }: ActivityPageProps) {
  const en = useLanguage() === 'en';
  const accountId = useAuthStore(state => state.user?.id);
  const session = useActivitySession(activityId, attemptId, userId ?? accountId ?? '', en, onAttemptNavigate);
  const { data, attempt, answers, error, loading, busy, saveState } = session;
  const [leaving, setLeaving] = useState(false);
  const [activeGap, setActiveGap] = useState('');
  const [now, setNow] = useState(Date.now());
  const appRef = useRef<HTMLDivElement>(null);
  const passageRef = useRef<CompleteTheWordsHandle>(null);
  const mainRef = useRef<HTMLElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const focusAfterStart = useRef(false);
  const gaps = useMemo(() => data ? activityGaps(data.spec.passage) : [], [data]);
  const answered = gaps.filter(gap => (answers[gap.id] ?? '').length === gap.missingLength).length;
  const result = attempt?.result;
  const showQuestion = attempt?.status === 'in_progress';
  const locked = busy || leaving || saveState === 'conflict';
  const elapsed = attempt ? activityElapsed(attempt, now) : '00:00';
  const saveLabel = saveState === 'saving' ? en ? 'Saving' : '保存中'
    : saveState === 'pending' ? en ? 'Not saved yet' : '待保存'
      : saveState === 'error' ? en ? 'Not synced' : '未同步'
        : saveState === 'conflict' ? en ? 'Changed elsewhere' : '版本冲突' : en ? 'Saved' : '已保存';

  useEffect(() => {
    const viewport = window.visualViewport;
    function fitViewport() {
      const app = appRef.current;
      if (!app) return;
      const top = Math.max(0, app.getBoundingClientRect().top - (viewport?.offsetTop ?? 0));
      app.style.setProperty('--activity-viewport-height', `${Math.max(0, (viewport?.height ?? window.innerHeight) - top)}px`);
      if (document.activeElement?.classList.contains('activity-gap-input')) {
        requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' }));
      }
    }
    fitViewport();
    viewport?.addEventListener('resize', fitViewport);
    window.addEventListener('resize', fitViewport);
    return () => {
      viewport?.removeEventListener('resize', fitViewport);
      window.removeEventListener('resize', fitViewport);
    };
  }, []);

  useEffect(() => {
    setNow(Date.now());
    if (attempt?.status !== 'in_progress') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.id, attempt?.status]);

  useEffect(() => {
    if (loading) return;
    const first = gaps.find(gap => (answers[gap.id] ?? '').length !== gap.missingLength)?.id ?? gaps[0]?.id ?? '';
    setActiveGap(first);
    mainRef.current?.scrollTo({ top: 0 });
    if (attempt?.status === 'submitted') resultRef.current?.focus({ preventScroll: true });
    if (attempt?.status === 'in_progress' && focusAfterStart.current && first) {
      const frame = requestAnimationFrame(() => {
        passageRef.current?.focus(first);
        if (document.activeElement?.classList.contains('activity-gap-input')) focusAfterStart.current = false;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [attempt?.id, attempt?.status, loading]);

  async function back() {
    if (busy || leaving) return;
    setLeaving(true);
    try {
      await session.flush();
      if (onBack) onBack();
      else navigate('/chat');
    } catch { /* The save error remains visible so leaving never silently discards an answer. */ }
    finally { setLeaving(false); }
  }

  function reloadSaved() {
    if (!window.confirm(en ? 'Replace this tab\'s local draft with the latest saved answers?' : '要放弃此标签页的本地草稿，并载入最新已保存答案吗？')) return;
    session.reload(true);
  }

  function submit() {
    const missing = gaps.length - answered;
    if (missing && !window.confirm(en
      ? `${missing} question${missing === 1 ? ' is' : 's are'} incomplete. Submit anyway?`
      : `还有 ${missing} 题未完成，仍要提交吗？`)) return;
    void session.submit();
  }

  function startPractice(restart = false) {
    focusAfterStart.current = true;
    void session.start(restart);
  }

  return <div className="activity-app" ref={appRef}>
    <header className="activity-topbar">
      <button type="button" className="activity-back" disabled={busy || leaving} onClick={() => void back()} aria-label={en ? 'Back' : '返回'}>
        <HugeiconsIcon icon={ArrowLeft02Icon} size={19} aria-hidden="true" />
      </button>
      <div className="activity-brand"><HfiLogo size="sm" /><span className="activity-brand-divider" aria-hidden="true" />
        <h1>TOEFL Reading <span>·</span> Complete the Words</h1></div>
      <div className="activity-top-meta">
        {showQuestion && <span className={`activity-save${saveState === 'saving' ? ' is-saving' : ''}`} data-state={saveState} role="status" aria-live="polite" aria-atomic="true">
          <HugeiconsIcon icon={saveState === 'saving' ? Loading03Icon : saveState === 'saved' ? CheckmarkCircle02Icon : saveState === 'pending' ? Clock01Icon : AlertCircleIcon} size={16} aria-hidden="true" />
          {saveLabel}
        </span>}
        {attempt && <span className="activity-clock"><HugeiconsIcon icon={Clock01Icon} size={17} aria-hidden="true" />
          <time aria-label={en ? 'Elapsed time' : '已用时间'}>{elapsed}</time></span>}
        {showQuestion && <button type="button" className="activity-submit" disabled={locked} onClick={submit}>
          {busy ? en ? 'Submitting…' : '正在提交…' : en ? 'Submit' : '提交'}
        </button>}
      </div>
    </header>

    {loading ? <div className="activity-state" role="status"><HugeiconsIcon icon={Loading03Icon} className="activity-spin" size={22} aria-hidden="true" />
      {en ? 'Opening practice…' : '正在打开练习…'}</div> : error && !data ? <main className="activity-state activity-load-error">
      <p className="activity-error" role="alert">{error}</p>
      <button type="button" className="activity-secondary" onClick={() => session.reload()}><HugeiconsIcon icon={RefreshIcon} size={17} aria-hidden="true" />{en ? 'Retry' : '重试'}</button>
    </main> : data && <>
      <div className="activity-progress">
        <div><strong>{data.activity.topic}</strong><span>{data.activity.grade} General English</span></div>
        <div className="activity-progress-count"><b>{result ? result.correct : answered}</b><span>/ {gaps.length} {result ? en ? 'correct' : '答对' : en ? 'answered' : '已答'}</span></div>
      </div>

      {error && <div className="activity-notice" data-state={saveState}>
        <p role="alert">{error}</p>
        {saveState === 'conflict' ? <button type="button" className="activity-secondary" disabled={busy || leaving} onClick={reloadSaved}>
          <HugeiconsIcon icon={RefreshIcon} size={17} aria-hidden="true" />{en ? 'Reload saved answers' : '重新载入已保存答案'}</button>
          : showQuestion && saveState !== 'saved' && <button type="button" className="activity-secondary" disabled={busy || leaving} onClick={() => void session.flush().catch(() => {})}>
            <HugeiconsIcon icon={RefreshIcon} size={17} aria-hidden="true" />{en ? 'Retry saving' : '重试保存'}</button>}
      </div>}

      <main className="activity-main" id="activity-main" ref={mainRef}>
        {!attempt && <section className="activity-intro">
          <div className="activity-intro-icon"><HugeiconsIcon icon={FilePlayIcon} size={27} aria-hidden="true" /></div>
          <h2>{data.activity.title}</h2>
          <p>{data.activity.difficulty} <span>·</span> {gaps.length} {en ? 'questions' : '空'}</p>
          <span className="activity-original">{en ? 'Original TOEFL-style practice · Not an official test' : '原创 TOEFL 风格练习 · 非官方试题'}</span>
          <button type="button" className="activity-start" disabled={busy || leaving} onClick={() => startPractice()}>
            {busy ? en ? 'Starting…' : '正在开始…' : en ? 'Start practice' : '开始练习'}
          </button>
        </section>}

        {attempt?.status === 'submitted' && result && <section className="activity-result" ref={resultRef} tabIndex={-1}
          aria-label={en ? `Practice result: ${result.correct} of ${result.total} correct` : `练习结果：${result.total} 题中答对 ${result.correct} 题`}>
          <div className="activity-result-score"><strong>{result.correct}<span> / {result.total}</span></strong>
            <p>{en ? 'Correct answers · Original practice' : '答对题数 · 原创练习'}</p></div>
          <div className="activity-result-actions">
            <button type="button" className="activity-secondary" disabled={busy || leaving} onClick={() => onExplain ? onExplain(data, attempt) : navigate('/chat')}>
              <HugeiconsIcon icon={AiChat02Icon} size={18} aria-hidden="true" />{en ? 'Ask AI' : '问 AI 讲解'}</button>
            <button type="button" className="activity-restart activity-secondary" disabled={busy || leaving} onClick={() => startPractice(true)}>
              <HugeiconsIcon icon={RefreshIcon} size={17} aria-hidden="true" />{busy ? en ? 'Starting…' : '正在开始…' : en ? 'Try again' : '再做一次'}
            </button>
          </div>
        </section>}

        {attempt && <>
          {showQuestion && <p className="activity-instructions">{en ? 'Complete each word with the missing letters.' : '根据短文语境，补全每个单词的缺失字母。'}</p>}
          <CompleteTheWords key={attempt.id} ref={passageRef} passage={data.spec.passage} result={result} answers={answers}
            disabled={!showQuestion || locked} activeGap={activeGap} onFocus={setActiveGap} onChange={session.changeAnswer} en={en} />
          {result && <section className="activity-review" aria-labelledby="activity-review-heading">
            <h2 id="activity-review-heading">{en ? 'Review' : '逐题回顾'}</h2>
            <ol>{result.items.map((item, index) => <li key={item.gapId} data-correct={item.correct}>
              <span className="activity-review-number">{index + 1}</span>
              <div><strong>{item.correct ? en ? `Correct: ${item.answer}` : `正确：${item.answer}`
                : en ? `Your answer: ${item.response ? `${gaps.find(gap => gap.id === item.gapId)?.prefix ?? ''}${item.response}` : 'Not answered'}`
                  : `你的答案：${item.response ? `${gaps.find(gap => gap.id === item.gapId)?.prefix ?? ''}${item.response}` : '未作答'}`}</strong>
                {!item.correct && <span className="activity-review-answer">{en ? 'Answer' : '正确答案'}: {item.answer}</span>}
                <p>{item.explanation}</p></div>
            </li>)}</ol>
          </section>}
        </>}
      </main>

      {showQuestion && <footer className="activity-question-nav">
        <span className="activity-nav-label">{en ? 'Questions' : '题目'}</span>
        <nav aria-label={en ? 'Question navigation' : '题目导航'}>{gaps.map((gap, index) => {
          const completed = (answers[gap.id] ?? '').length === gap.missingLength;
          return <button type="button" key={gap.id} disabled={locked} onClick={() => passageRef.current?.focus(gap.id)}
            aria-label={en ? `Go to question ${index + 1}${completed ? ', answered' : ', incomplete'}` : `跳转到第 ${index + 1} 题，${completed ? '已作答' : '未完成'}`}
            aria-current={activeGap === gap.id ? 'step' : undefined} data-answered={completed}>
            {index + 1}</button>;
        })}</nav>
        <span className="activity-nav-progress">{answered}/{gaps.length}</span>
      </footer>}
    </>}
  </div>;
}
