import { apiOrigin } from '../lib/apiOrigin.ts';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowLeft01Icon, ArrowRight01Icon, ArrowUpRight01Icon,
} from '@hugeicons/core-free-icons';
import type { Course } from '@hfi/shared';
import { defaultChat, type CatalogModel } from '@/components/ui/ReplyTierSlider';
import { CourseMark } from '@/components/ui/CourseMark';
import { HandStatus } from '@/components/ui/HandStatus';
import { apiRequest, getStoredToken, tokenMatchesAccount } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import type { Chat } from '@/lib/chatHistory';
import { readChatReply } from '@/lib/chatReply';
import { splitSources } from '@/lib/chatSources';
import { followUpMessages, learningReview, parseFollowUps, reviewMessages, type StudyQuestion } from '@/lib/learningReview';
import { t, useLanguage } from '@/lib/locale';
import './learning-progress.css';

type DashboardProps = {
  today: Date;
  courses: Course[];
  chats: Chat[];
  historyFailed: boolean;
  open: (courseId: string, chat?: Chat, question?: string) => void;
};

const halfDay = 12 * 60 * 60 * 1000;
type CachedStudy = { key: string; at: number; body: string };

function readCache(key: string): CachedStudy[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
    return entries.filter((entry: CachedStudy) => typeof entry.body === 'string' &&
      entry.at <= Date.now() && Date.now() - entry.at < halfDay);
  } catch { return []; }
}

function useStudyGeneration<T>(
  task: 'study-recap' | 'study-questions',
  items: StudyQuestion[],
  messages: () => ReturnType<typeof reviewMessages>,
  parse: (text: string) => T,
  total = items.length,
) {
  const locale = useLanguage();
  const client = useQueryClient();
  const user = useAuthStore(s => s.user!.id);
  const storage = `hfi:${user}:${locale}:${task}`;
  const recap = task === 'study-recap';
  const key = recap ? String(Math.floor(total / 5)) : JSON.stringify([items[0].chat.id, items[0].chat.updated]);
  const enabled = !recap || total >= 5;
  const cached = enabled && readCache(storage).find(entry => entry.key === key);
  const result = useQuery({
    queryKey: [storage, key], enabled, retry: false, retryOnMount: false,
    staleTime: halfDay, gcTime: halfDay,
    initialData: cached || undefined,
    initialDataUpdatedAt: cached ? cached.at : undefined,
    refetchInterval: query => Math.max(1000, halfDay + (Math.max(query.state.dataUpdatedAt, query.state.errorUpdatedAt) || Date.now()) - Date.now()),
    queryFn: async ({ signal }) => {
      const models = await client.fetchQuery({
        queryKey: ['models-catalog'],
        queryFn: () => apiRequest<CatalogModel[]>('/api/v1/models/catalog'),
        networkMode: 'always',
      });
      signal.throwIfAborted();
      const tier = defaultChat(models.data);
      if (!tier) throw new Error(t('暂时没有可用的助手，请稍后再试。'));
      const token = getStoredToken();
      if (!tokenMatchesAccount(token, user)) throw new Error(t('登录已过期，请重新登录。'));
      const response = await fetch(apiOrigin + '/api/v1/playground/chat', {
        method: 'POST', signal, credentials: 'include',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: tier.model.publicModelId, reasoningEffort: tier.effort, stream: false,
          messages: messages(),
        }),
      });
      if (!response.ok) throw new Error(t('暂时无法回复，请稍后再试。'));
      const text = await readChatReply(response, signal, () => {}, () => {
        throw new Error(t('没有收到回复，请再试一次。'));
      });
      const body = splitSources(text).body.trim();
      if (!body) throw new Error(t('没有收到回复，请再试一次。'));
      parse(body);
      const entry = { key, body, at: Date.now() };
      try {
        const previous = recap ? [] : readCache(storage).filter(item => item.key !== key).slice(0, 11);
        localStorage.setItem(storage, JSON.stringify([entry, ...previous]));
      } catch { /* The in-memory query cache still works. */ }
      return entry;
    },
    select: entry => parse(entry.body),
  });
  return {
    data: result.data, busy: result.isFetching, failed: result.isError,
  };
}

function StudyProgress({ topics, courses, today, open }: Pick<DashboardProps, 'courses' | 'today' | 'open'> & {
  topics: StudyQuestion[];
}) {
  const locale = useLanguage();
  const en = locale === 'en';
  const [selected, setSelected] = useState('');
  const index = Math.max(0, topics.findIndex(item => item.chat.id === selected));
  const topic = topics[index];
  const { chat, question, courseId } = topic;
  const course = courses.find(c => c.id === courseId)!;
  const followUps = useStudyGeneration('study-questions', [topic], () => followUpMessages(topic, courses, en), parseFollowUps);
  const updated = new Date(chat.updated);
  const dateTime = new Intl.DateTimeFormat(locale, {
    year: updated.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  const newer = en ? 'Newer question' : '较新的问题';
  const older = en ? 'Older question' : '更早的问题';
  return <>
    <header>
      <h2>{en ? 'Study progress' : '学习进度'}</h2>
      {topics.length > 1 && <div className="progress-pager">
        <button type="button" className="shell-icon" aria-label={newer} title={newer} disabled={!index}
          onClick={() => setSelected(topics[index - 1].chat.id)}>
          <HugeiconsIcon icon={ArrowLeft01Icon} size={17} aria-hidden />
        </button>
        <span>{index + 1} / {topics.length}</span>
        <button type="button" className="shell-icon" aria-label={older} title={older} disabled={index === topics.length - 1}
          onClick={() => setSelected(topics[index + 1].chat.id)}>
          <HugeiconsIcon icon={ArrowRight01Icon} size={17} aria-hidden />
        </button>
      </div>}
    </header>
    <div aria-live="polite" aria-atomic="true">
      <div className="progress-meta">
        <span><CourseMark course={course} size={16} />{course[en ? 'en' : 'zh']}</span>
        <time dateTime={updated.toISOString()}>{dateTime.format(updated)}</time>
      </div>
      <p className="progress-question" title={question}>{question}</p>
    </div>
    <div className="progress-actions">
      <button type="button" className="progress-resume" onClick={() => open(courseId, chat)}>
        {en ? 'Resume chat' : '继续对话'}<HugeiconsIcon icon={ArrowUpRight01Icon} size={16} aria-hidden />
      </button>
    </div>
    <div aria-live="polite">
      {followUps.busy ? <HandStatus>{en ? 'Writing follow-ups…' : '正在生成追问…'}</HandStatus>
        : followUps.failed && <p className="progress-status" role="alert">{en ? 'Could not generate three follow-ups.' : '未能生成三个追问。'}</p>}
      {followUps.data && <ul className="progress-questions">
        {followUps.data.map(text => <li key={text}>
          <button type="button" onClick={() => open(courseId, chat, text)}>
            <bdi>{text}</bdi><HugeiconsIcon icon={ArrowUpRight01Icon} size={16} aria-hidden />
          </button>
        </li>)}
      </ul>}
    </div>
  </>;
}

export function LearnDashboard({ courses, chats, historyFailed, today, open }: DashboardProps) {
  const locale = useLanguage();
  const en = locale === 'en';
  const { days, progress, recent } = learningReview(chats, courses, today);
  const total = days.reduce((count, day) => count + day.count, 0);
  const recap = useStudyGeneration('study-recap', recent, () => reviewMessages(recent, courses, en), text => text, total);
  const monthDay = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: en ? 'short' : 'narrow' });
  return <div className="learn-dashboard">
    <section className="learning-progress">
      {progress.length ? <StudyProgress key={progress[0].chat.id} topics={progress} courses={courses} today={today} open={open} />
        : <>
          <header><h2>{en ? 'Study progress' : '学习进度'}</h2></header>
          <p className="progress-status" role="status">{historyFailed ? t('此浏览器无法保存对话记录。') :
            en ? 'No course conversations yet.' : '还没有课程对话。'}</p>
        </>}
    </section>
    <section className="learning-recap">
      <header>
        <h2>{en ? 'AI study recap' : 'AI 学习小结'}</h2>
        <span>{en ? 'Last 7 days' : '近 7 天'}</span>
      </header>
      <ol className="study-days">
        {days.map(({ date, count }, i) => {
          const label = `${monthDay.format(date)} · ${count} ${en ? count === 1 ? 'chat' : 'chats' : '次课程对话'}`;
          return <li key={date.getTime()} title={label} aria-label={label} data-active={count > 0}
            aria-current={i === 6 ? 'date' : undefined}>
            <span>{weekday.format(date)}</span><b>{date.getDate()}</b>
          </li>;
        })}
      </ol>
      <div className="recap-result" aria-live="polite">
        {recap.data && <p>{recap.data}</p>}
        {recap.busy ? <HandStatus>{en ? 'Writing your recap…' : '正在生成小结…'}</HandStatus>
          : recap.failed ? <span role="alert">{en ? 'Could not generate recap.' : '小结生成失败。'}</span>
          : !total ? <span>{en ? 'No activity in the last week.' : '近 7 天暂无学习记录。'}</span>
          : !recap.data && <span>{en ? `${total} / 5 course chats` : `课程对话 ${total} / 5`}</span>}
      </div>
    </section>
  </div>;
}
