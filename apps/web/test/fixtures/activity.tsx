import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ActivityAttempt, ActivitySegment, PublicActivity } from '@hfi/shared';
import { ActivityPage } from '../../src/pages/ActivityPage';
import '../../src/styles.css';

const activityId = 'fixture-ctest';
const storeKey = 'hfi-fixture-activity-server-v1';
const words = [
  ['resea', 'rch'], ['pla', 'nts'], ['wa', 'ter'], ['tempe', 'rature'], ['ins', 'ects'],
  ['nat', 'ural'], ['met', 'hods'], ['comp', 'are'], ['res', 'ults'], ['envir', 'onment'],
];
const text = [
  'A school garden can become a useful place for scientific ',
  '. Students begin by choosing several kinds of ',
  ' and recording how much light each one receives. They give every group the same amount of ',
  ', but grow some groups in shade and others in direct sunlight. Each morning, students measure the ',
  ' near the leaves. They also count the ',
  ' that visit the flowers. These observations reveal how living things respond to ',
  ' changes. To make their findings reliable, the class agrees on common ',
  ' for collecting information. At the end of the month, teams ',
  ' their notes and draw simple graphs. Some ',
  ' may be unexpected, so students repeat parts of the experiment before forming a conclusion. In this way, a small garden helps them understand their local ',
  ' while learning how evidence supports an explanation.',
];
const passage: ActivitySegment[] = [];
for (let index = 0; index < words.length; index++) {
  passage.push({ type: 'text', value: text[index] }, { type: 'gap', id: `gap-${index + 1}`, prefix: words[index][0], missingLength: words[index][1].length });
}
passage.push({ type: 'text', value: text[words.length] });
const activity: PublicActivity['activity'] = {
  id: activityId, courseId: 'y9-general-english', grade: 'Y9', type: 'toefl.complete_the_words',
  title: 'A School Garden as a Living Laboratory', topic: 'School gardens', difficulty: 'B1–B2', createdAt: new Date().toISOString(),
};
interface MockServer { attempts: ActivityAttempt[] }
const readServer = (): MockServer => JSON.parse(localStorage.getItem(storeKey) ?? '{"attempts":[]}');
const writeServer = (state: MockServer) => localStorage.setItem(storeKey, JSON.stringify(state));
let offline = false;
const realFetch = window.fetch.bind(window);
const success = (data: unknown) => new Response(JSON.stringify({ ok: true, data }), { headers: { 'Content-Type': 'application/json' } });
const failure = (status: number, message: string) => new Response(JSON.stringify({ ok: false, error: { code: 'fixture_error', message } }), { status, headers: { 'Content-Type': 'application/json' } });

window.fetch = async (input, options) => {
  const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin).pathname;
  if (!path.startsWith('/api/v1/activities/') && !path.startsWith('/api/v1/activity-attempts/')) return realFetch(input, options);
  await new Promise(resolve => setTimeout(resolve, 120));
  if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (offline) throw new TypeError('Fixture is offline');
  const server = readServer();
  const body = options?.body ? JSON.parse(String(options.body)) : {};
  if (path === `/api/v1/activities/${activityId}` && (!options?.method || options.method === 'GET')) {
    return success({ activity, spec: { passage, timeLimitSeconds: null }, latestAttempt: server.attempts.at(-1) ?? null });
  }
  if (path === `/api/v1/activities/${activityId}/attempts`) {
    const latest = server.attempts.at(-1);
    if (latest?.status === 'in_progress' && !body.restart) return success(latest);
    const now = new Date().toISOString();
    const attempt: ActivityAttempt = { id: `fixture-attempt-${Date.now()}`, activityId, status: 'in_progress', responses: {}, version: 0, startedAt: now, updatedAt: now };
    server.attempts.push(attempt); writeServer(server);
    return success(attempt);
  }
  const match = path.match(/^\/api\/v1\/activity-attempts\/([^/]+)(?:\/(responses|submit))?$/);
  const attempt = server.attempts.find(item => item.id === match?.[1]);
  if (!attempt) return failure(404, '练习不存在');
  if (!match?.[2]) return success(attempt);
  if (match[2] === 'submit' && attempt.status === 'submitted') return success(attempt);
  if (attempt.status !== 'in_progress' || body.expectedVersion !== attempt.version) return failure(409, '这份练习已在其他页面更新');
  attempt.version++;
  attempt.updatedAt = new Date().toISOString();
  if (match[2] === 'responses') attempt.responses = body.responses;
  else {
    const items = words.map(([prefix, ending], index) => {
      const gapId = `gap-${index + 1}`;
      const response = attempt.responses[gapId] ?? '';
      return { gapId, response, correct: response.toLowerCase() === ending, answer: `${prefix}${ending}`, explanation: `“${prefix}${ending}”符合此处的句意和语法结构。` };
    });
    attempt.status = 'submitted';
    attempt.result = { correct: items.filter(item => item.correct).length, total: items.length, items, submittedAt: attempt.updatedAt };
  }
  writeServer(server);
  return success(attempt);
};

function Preview() {
  const [disconnected, setDisconnected] = useState(false);
  const [revision, setRevision] = useState(0);
  const [exit, setExit] = useState('');
  const [attemptId, setAttemptId] = useState(new URLSearchParams(window.location.search).get('attemptId') ?? undefined);
  function changeAttempt(_activityId: string, id: string) {
    window.history.replaceState(null, '', `${window.location.pathname}?${new URLSearchParams({ attemptId: id })}`);
    setAttemptId(id);
  }
  return <>
    <div className="fixture-controls">
      <button type="button" onClick={() => { offline = !offline; setDisconnected(offline); if (!offline) window.dispatchEvent(new Event('online')); }}>{disconnected ? '恢复网络' : '模拟断网'}</button>
      <button type="button" onClick={() => { const server = readServer(); const current = server.attempts.at(-1); if (current?.status === 'in_progress') { current.version++; current.responses['gap-1'] = 'rch'; writeServer(server); } }}>模拟其他标签保存</button>
      <button type="button" onClick={() => { localStorage.removeItem(storeKey); for (const key of Object.keys(sessionStorage)) if (key.startsWith('hfi-activity-draft:fixture-user:')) sessionStorage.removeItem(key); window.history.replaceState(null, '', window.location.pathname); setAttemptId(undefined); setExit(''); setRevision(value => value + 1); }}>重置测试</button>
    </div>
    <div className="fixture-stage">{exit ? <div className="fixture-exit"><p role="status">{exit}</p><button type="button" onClick={() => setExit('')}>重新打开练习</button></div>
      : <ActivityPage key={revision} activityId={activityId} attemptId={attemptId} userId="fixture-user" onAttemptNavigate={changeAttempt} onBack={() => setExit('已保存并返回')}
        onExplain={(data, attempt) => setExit(`讲评已交接：${data.activity.title} · ${attempt.result?.correct}/${attempt.result?.total}`)} />}</div>
  </>;
}

createRoot(document.getElementById('root')!).render(<Preview />);
