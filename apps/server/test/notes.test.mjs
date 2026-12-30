import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { courses } from '@hfi/shared';

const dataDir = mkdtempSync(join(tmpdir(), 'hifive-notes-'));
after(() => rmSync(dataDir, { recursive: true, force: true }));
Object.assign(process.env, {
  NODE_ENV: 'development', STORAGE_DRIVER: 'file', REDIS_URL: '', DATABASE_URL: '',
  HFI_DATA_DIR: dataDir,
  SMTP_ENABLED: 'false', SMTP_PASS: '', DEFAULT_MAGPIE_KEY: '', SMTP_FROM_NAME: 'HFI AI Platform',
});
const { createApp } = await import('../dist/app.js');
const { store } = await import('../dist/db/store.js');
const { loadStore, saveStore } = await import('../dist/db/persistence.js');
const { signAccessToken } = await import('../dist/security/jwt.js');

async function headersFor(user) {
  return { Authorization: `Bearer ${await signAccessToken({
    sub: user.id, role: user.role, email: user.email, username: user.username,
  })}` };
}

test('HiFive upgrades legacy defaults without renaming custom settings or model IDs', async () => {
  await loadStore();
  assert.equal(store.smtpConfig.fromName, 'HiFive');
  const fast = store.models.find(m => m.publicModelId === 'hfi-fast');
  fast.displayName = 'HFI Fast (AWS Quick)';
  store.models.find(m => m.publicModelId === 'hfi-smart').displayName = 'Custom';
  store.systemSettings.platformName = 'HFI AI Platform';
  store.smtpConfig.fromName = 'Library';
  delete store.notes;
  await saveStore();
  await loadStore();
  assert.deepEqual(store.notes, []);
  assert.equal(store.systemSettings.platformName, 'HiFive');
  assert.equal(store.smtpConfig.fromName, 'Library');
  assert.equal(store.models.find(m => m.publicModelId === 'hfi-fast').displayName, 'HiFive Fast (AWS Quick)');
  assert.equal(store.models.find(m => m.publicModelId === 'hfi-smart').displayName, 'Custom');
  store.systemSettings.platformName = 'School';
  store.smtpConfig.fromName = 'HFI Token Platform';
  await saveStore();
  await loadStore();
  assert.equal(store.systemSettings.platformName, 'School');
  assert.equal(store.smtpConfig.fromName, 'HiFive');
});

test('class notes are private to signed-in members, searchable and removable by owner or admin', async () => {
  await loadStore();
  const app = createApp();
  const [admin, owner] = store.users;
  const peer = { ...owner, id: crypto.randomUUID(), username: 'peer', email: 'peer@example.org' };
  store.users.push(peer);
  async function client(user) {
    const headers = user ? await headersFor(user) : {};
    return async (path = '', method = 'GET', body, status = 200) => {
      const res = await app.request('/api/v1/notes' + path, { method, headers, body: JSON.stringify(body) });
      assert.equal(res.status, status);
      return (await res.json()).data;
    };
  }
  const guest = await client();
  const author = await client(owner);
  const reader = await client(peer);
  const moderator = await client(admin);
  const note = { courseId: courses[0].id, title: 'Review', body: 'Supply' };
  await guest('', 'GET', undefined, 401);
  await guest('', 'POST', note, 401);
  await guest('/id', 'DELETE', undefined, 401);
  for (const bad of [{ courseId: '?' }, { title: ' ' }, { title: 'x'.repeat(81) }, { body: 'x'.repeat(6001) }]) {
    await author('', 'POST', { ...note, ...bad }, 400);
  }
  const first = await author('', 'POST', { ...note, userId: peer.id }, 201);
  assert.ok(first.id && Number.isFinite(Date.parse(first.createdAt)));
  assert.deepEqual(first, { ...note, id: first.id, createdAt: first.createdAt, mine: true });
  // Retrying a legacy post after upgrading must not change its attribution.
  assert.deepEqual(await author('', 'POST', { ...note, showAuthor: true }), first);
  await guest('/' + first.id, 'GET', undefined, 401);
  assert.deepEqual(await reader('/' + first.id), { ...first, mine: false });
  const second = await reader('', 'POST', {
    ...note, courseId: courses[1].id, title: 'Quiz', showAuthor: true, userId: owner.id, author: owner.username,
  }, 201);
  assert.equal(second.author, peer.username);
  store.notes = [];
  await loadStore();
  assert.deepEqual(await reader(`?courseId=${note.courseId}&q=SUPPLY`), { items: [{ ...first, mine: false }], total: 1 });
  assert.equal((await reader('?q=' + encodeURIComponent(owner.username))).total, 0);
  assert.deepEqual(await author('?q=PEER'), { items: [{ ...second, mine: false }], total: 1 });
  assert.deepEqual(await reader('?mine=1&q=quiz'), { items: [second], total: 1 });
  await reader('/' + first.id, 'DELETE', undefined, 403);
  await moderator('/' + second.id, 'DELETE');
  await reader('/' + second.id, 'DELETE', undefined, 404);
  for (let i = 1; i <= 15; i++) await author('', 'POST', { ...note, title: `Note ${i}` }, 201);
  const page = await author();
  assert.equal(page.total, 16);
  assert.equal(page.items.length, 15);
  assert.equal(page.items[0].title, 'Note 15');
  assert.deepEqual(await author('?page=2'), { items: [first], total: 16 });
  await author('/' + first.id, 'DELETE');
  await author('/' + first.id, 'GET', undefined, 404);
  await loadStore();
  assert.equal((await author()).total, 15);
  const body = 'Supply\n\n$$Q=6-\\frac{t}{3}$$\n\n```hifi\n{"type":"tax","at":7}\n```';
  const lesson = await author('', 'POST', { courseId: 'ecc', title: 'English presentation', body }, 201);
  await loadStore();
  assert.equal((await reader('/' + lesson.id)).body, body);
  for (const grade of ['Y9', 'Y10', 'Y11', 'Y12']) {
    assert.equal((await reader(`?courseId=ecc&grade=${grade}`)).total, grade === 'Y10' ? 1 : 0);
  }
});

test('the plaza filters before paging and counts every matching course across subjects', async t => {
  await loadStore();
  const app = createApp();
  const [peer, owner] = store.users;
  const headers = await headersFor(owner);
  const original = store.notes;
  t.after(() => { store.notes = original; });
  function row(courseId, userId = owner.id) {
    return { id: crypto.randomUUID(), courseId, userId, createdAt: new Date().toISOString(), title: 'Review', body: 'Notes' };
  }
  store.notes = [
    ...Array.from({ length: 16 }, () => row('ap-calculus-bc')),
    row('ap-statistics'), row('math-1'), row('ap-biology', peer.id), row('french'),
    { ...row('german'), file: { name: 'verbs.pdf', size: 10 } },
    row('second-language'), row('retired'),
  ];
  async function get(params, status = 200) {
    const res = await app.request('/api/v1/notes?' + new URLSearchParams(params), { headers });
    assert.equal(res.status, status);
    return (await res.json()).data;
  }
  for (const grade of ['Y11', 'Y12']) {
    const data = await get({ subject: 'math', courseId: 'ap-calculus-bc', grade, kind: 'note', facets: '1', page: '2' });
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].courseId, 'ap-calculus-bc');
    assert.equal(data.total, 16);
    assert.deepEqual(data.countsBySubject, { math: 17, science: 1, other: 2 });
    assert.deepEqual(data.countsByCourse, { 'ap-calculus-bc': 16, 'ap-statistics': 1, 'ap-biology': 1, french: 1, 'second-language': 1 });
  }
  assert.equal((await get({ grade: 'Y9', subject: 'math' })).total, 1);
  assert.equal((await get({ subject: 'math', courseId: 'french' })).total, 0);
  assert.equal((await get({ subject: 'other' })).total, 3);
  for (const q of ['二外', '第二外语', 'Second foreign language']) {
    assert.equal((await get({ q, subject: 'other', grade: 'Y10' })).total, 3);
  }
  assert.equal((await get({ q: '自然科学', grade: 'Y11' })).total, 1);
  assert.equal((await get({ subject: 'other', grade: 'Y9' })).total, 0);
  assert.equal((await get({ facets: '1' })).countsBySubject.other, 3);
  assert.equal((await get({ q: 'AP微积分' })).total, 16);
  assert.equal((await get({ q: 'bIOlogy' })).total, 1);
  assert.deepEqual((await get({ facets: '1', q: 'biology', mine: '1' })).countsBySubject, {});
  const files = await get({ grade: 'Y10', facets: '1', kind: 'file', q: 'verbs' });
  assert.equal(files.total, 1);
  assert.deepEqual(files.countsBySubject, { other: 1 });
  assert.deepEqual(files.countsByCourse, { german: 1 });
  for (const bad of [{ subject: 'none' }, { kind: 'image' }, { grade: 'Y13' }, { facets: '2' }]) {
    await get(bad, 400);
  }

  store.notes = [
    row('critical-perspectives'), row('ap-english-language'), row('ap-computer-science-a'),
    row('ap-physics-2-plus'), row('ap-physics-2'), row('ap-microeconomics'),
    row('ap-seminar'), row('y9-chinese-literature'), row('second-language'),
  ];
  const all = await get({ facets: '1' });
  assert.deepEqual(all.countsBySubject, { english: 2, math: 1, science: 2, society: 1, other: 3 });
  assert.equal(all.countsByCourse['ap-physics-2'], 2);
  for (const [subject, grade, expected] of [
    ['english', 'Y10', 'critical-perspectives'], ['english', 'Y11', 'ap-english-language'],
    ['math', 'Y11', 'ap-computer-science-a'], ['society', 'Y10', 'ap-microeconomics'],
    ['other', 'Y9', 'y9-chinese-literature'], ['other', 'Y12', 'second-language'],
  ]) {
    assert.deepEqual((await get({ subject, grade })).items.map(item => item.courseId), [expected]);
  }
  assert.equal((await get({ q: '二外' })).total, 1);
  const physics = await get({ subject: 'science', grade: 'Y10', q: '物理 2', courseId: 'ap-physics-2' });
  assert.deepEqual(physics.items.map(item => item.courseId), ['ap-physics-2-plus', 'ap-physics-2']);
});

test('students can change their public profile without changing sign-in credentials', async () => {
  await loadStore();
  const app = createApp();
  const user = store.users[1];
  const headers = await headersFor(user);
  const update = data => app.request('/api/v1/me/profile', { method: 'PATCH', headers, body: JSON.stringify(data) });
  assert.equal((await update({ nickname: 'Alex', avatar: 'https://invalid.example' })).status, 400);
  assert.equal((await update({ nickname: 'Alex', avatar: '', role: 'admin' })).status, 400);
  assert.equal((await update({ nickname: '  小明 ', avatar: '' })).status, 200);
  await loadStore();
  const {data} = await (await app.request('/api/v1/me', {headers})).json();
  assert.equal(data.nickname, '小明');
  assert.equal(data.username, user.username);
  const catalog = await (await app.request('/api/v1/models/catalog', {headers})).json();
  assert.deepEqual(catalog.data.map(m => m.publicModelId), ['hfi-fast', 'hfi-balanced', 'hfi-smart', 'hfi-advanced']);
});

test('attached files stay encrypted outside the snapshot and are available only while shared', async () => {
  await loadStore();
  const app = createApp();
  const [admin, owner] = store.users;
  const reader = await headersFor(admin);
  const author = await headersFor(owner);
  const root = '/api/v1/notes';
  const limit = 10 * 1024 * 1024;
  function upload(name, content, headers = author, duplicate = false, showAuthor = true) {
    const body = new FormData();
    body.set('courseId', 'ap-calculus-bc');
    body.set('title', 'Integration');
    body.set('body', '');
    if (showAuthor) body.set('showAuthor', 'true');
    body.set('file', new Blob([content]), name);
    if (duplicate) body.append('file', new Blob([content]), name);
    return app.request(root, { method: 'POST', headers, body });
  }
  assert.equal((await upload('review.txt', 'test', {})).status, 401);
  assert.equal((await upload('review.html', 'test')).status, 400);
  assert.equal((await upload('review.txt', '')).status, 400);
  assert.equal((await upload('review.txt', 'test', author, true)).status, 400);

  const legacy = await upload('old.txt', 'old', author, false, false);
  assert.equal(legacy.status, 201);
  const oldFile = (await legacy.json()).data;
  assert.equal(oldFile.author, undefined);
  const name = '微积分 TestSheet.PDF';
  const bytes = Buffer.alloc(limit + 65536, 0xff);
  bytes.write('%PDF-1.7\nSample course file content');
  const posted = await upload(name, bytes);
  assert.equal(posted.status, 201);
  const {data: note} = await posted.json();
  assert.equal(note.body, '');
  assert.deepEqual(note.file, { name, size: bytes.length });
  const disk = join(process.env.HFI_DATA_DIR, 'note-files', note.id + '.enc');
  assert.ok(!readFileSync(disk).includes(bytes.subarray(0, 32)));
  assert.ok(statSync(join(process.env.HFI_DATA_DIR, 'console-v1.enc')).size < limit);
  store.notes = [];
  await loadStore();
  const listed = await app.request(root + '?q=testsheet', { headers: reader });
  assert.deepEqual((await listed.json()).data, { items: [{ ...note, mine: false }], total: 1 });
  assert.equal(note.author, owner.username);
  const byAuthor = await app.request(root + '?q=' + encodeURIComponent(owner.username), { headers: reader });
  const byAuthorData = (await byAuthor.json()).data;
  assert.deepEqual(byAuthorData, { items: [{ ...note, mine: false }], total: 1 });
  const oldDetails = await app.request(root + '/' + oldFile.id, { headers: reader });
  assert.deepEqual((await oldDetails.json()).data, { ...oldFile, mine: false });
  const noAuthor = await app.request(root + '?q=hfi_admin', { headers: author });
  assert.equal((await noAuthor.json()).data.total, 0);
  const path = root + '/' + note.id;
  assert.equal((await app.request(path + '/file')).status, 401);
  const download = await app.request(path + '/file', { headers: reader });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('Content-Disposition'), `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  assert.equal(download.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
  assert.equal((await app.request(path, { method: 'DELETE', headers: reader })).status, 200);
  assert.equal(existsSync(disk), false);
  await loadStore();
  assert.equal((await app.request(path + '/file', { headers: author })).status, 404);
});
