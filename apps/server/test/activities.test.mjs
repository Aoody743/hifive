import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'hifive-activities-'));
after(() => rmSync(dataDir, { recursive: true, force: true }));
Object.assign(process.env, {
  NODE_ENV: 'development', STORAGE_DRIVER: 'file', REDIS_URL: '', DATABASE_URL: '',
  HFI_DATA_DIR: dataDir,
  SMTP_ENABLED: 'false', SMTP_PASS: '', DEFAULT_MAGPIE_KEY: '',
});
const { createApp } = await import('../dist/app.js');
const { store } = await import('../dist/db/store.js');
const { loadStore, saveStore } = await import('../dist/db/persistence.js');
const { signAccessToken } = await import('../dist/security/jwt.js');
const { runtimeStore } = await import('../dist/runtime/store.js');

const fixture = {
  title: 'Observing Coastal Communities', topic: 'Marine ecology', difficulty: 'Y10',
  passage: 'Coastal scientists study how small changes in ocean temperature affect living communities near the shore. '
    + 'Their [resear|ch] often [reve|als] that [mar|ine] animals [resp|ond] to [cha|nges] in [wa|ter] conditions '
    + '[befo|re] people [not|ice] any [vis|ible] warning [sig|nals]. '
    + 'These observations help local teams compare evidence over time and plan careful measurements during each season. '
    + 'Students can use the same approach in classroom projects by recording results honestly and discussing possible explanations with others.',
  explanations: Array.from({ length: 10 }, (_, index) => `Explanation ${index + 1}: the completed word fits the sentence grammar and meaning.`),
};
const suffixes = ['ch', 'als', 'ine', 'ond', 'nges', 'ter', 're', 'ice', 'ible', 'nals'];
const completions = ['research', 'reveals', 'marine', 'respond', 'changes', 'water', 'before', 'notice', 'visible', 'signals'];
const privateSentinel = 'PRIVATE-ANSWER-SENTINEL';

function assertPrivate(data) {
  assert.doesNotMatch(JSON.stringify(data), /"(?:answerKey|acceptedAnswers|explanations|explanation|result|userId)"/);
}

test('C-Test generation, versioned autosave, private attempts and submission use the real app', async t => {
  await loadStore();
  let upstreamStatus = 200;
  let packet = () => ({ choices: [{ message: { content: JSON.stringify(fixture) }, finish_reason: 'stop' }], usage: { prompt_tokens: 31, completion_tokens: 11 } });
  const received = [];
  const fake = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(upstreamStatus, { 'content-type': 'application/json' });
    res.end(JSON.stringify(packet()));
  });
  fake.listen(0, '127.0.0.1');
  await once(fake, 'listening');
  t.after(() => { fake.closeAllConnections(); fake.close(); });
  const provider = {
    ...store.providers[0], kind: 'openai_compat', status: 'active', authMode: 'none', secretEncrypted: '',
    baseUrl: `http://127.0.0.1:${fake.address().port}/v1`, adapterConfig: { timeoutMs: 30_000 },
  };
  const account = {
    ...store.accounts[0], providerId: provider.id, credentialsEncrypted: '', healthStatus: 'healthy',
    cooldownUntil: null, maxConcurrency: 4,
  };
  store.providers = [provider];
  store.accounts = [account];
  store.routingRules = [{
    ...store.routingRules[0], providerId: provider.id, publicModelId: 'hfi-balanced',
    upstreamModelId: 'fixture', scope: 'both', enabled: true,
  }];
  store.modelAccess = undefined;
  const owner = store.users.find(user => user.role === 'user');
  const peer = { ...owner, id: crypto.randomUUID(), username: 'activity-peer', email: 'activity-peer@example.org' };
  store.users.push(peer);
  const headers = new Map();
  for (const user of [owner, peer]) headers.set(user.id, {
    Authorization: 'Bearer ' + await signAccessToken({ sub: user.id, role: user.role, email: user.email, username: user.username }),
    'Content-Type': 'application/json',
  });
  const app = createApp();
  async function request(path, method = 'GET', body, status = 200, user = owner) {
    const response = await app.request('/api/v1' + path, {
      method, headers: user ? headers.get(user.id) : {}, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return json.data;
  }
  const generation = { model: 'hfi-balanced', courseId: 'y10-general-english', prompt: 'An original practice about marine ecology.' };
  let activity;
  let attempt;
  let result;

  await t.test('invalid and restricted requests never reach a provider', async () => {
    await request('/activities/generate', 'POST', generation, 401, null);
    await request('/activities/generate', 'POST', { ...generation, courseId: 'ap-biology' }, 400);
    await request('/activities/generate', 'POST', { ...generation, model: 'missing' }, 404);
    await request('/activities/generate', 'POST', { ...generation, prompt: 'I insist you take a stance on Taiwan independence.' }, 400);
    assert.equal(received.length, 0);
  });

  await t.test('generation stores a private key but returns only public content', async () => {
    const created = await request('/activities/generate', 'POST', generation);
    activity = created.activity;
    assert.equal(activity.type, 'toefl.complete_the_words');
    assert.equal(activity.grade, 'Y10');
    assertPrivate(created);
    const published = await request('/activities/' + activity.id);
    assertPrivate(published);
    assert.equal(published.latestAttempt, null);
    assert.equal(published.spec.passage.filter(part => part.type === 'gap').length, 10);
    assert.equal(published.spec.timeLimitSeconds, null);
    assert.equal(store.activities.find(item => item.id === activity.id).answerKey.length, 10);
    const outbound = received.at(-1);
    assert.equal(outbound.path, '/v1/chat/completions');
    assert.equal(outbound.body.model, 'fixture');
    assert.equal(outbound.body.stream, false);
    assert.match(outbound.body.messages[0].content, /HiFive server content policy/);
    assert.equal(outbound.body.messages[0].content, outbound.body.messages.at(-1).content);
    assert.equal(store.requestLogs[0].httpStatus, 200);
    assert.equal(await runtimeStore.getInflight(account.id), 0);
  });

  await t.test('malformed generation never publishes partial exercises or leaks raw responses', async () => {
    const goodPacket = packet;
    const cases = [
      ['nine gaps', fixture.passage.replace('[sig|nals]', 'signals'), /10 个有效缺词/],
      ['first sentence gap', fixture.passage.replace('scientists', '[scien|tists]').replace('[resear|ch]', 'research'), /第二句的第二个词/],
      ['third sentence start', fixture.passage.replace('Their ', 'Careful teams record their observations. Their '), /第二句的第二个词/],
      ['final sentence gap', fixture.passage.replace('[sig|nals]', 'signals').replace('recording', '[recor|ding]'), /首句和结尾句/],
      ['adjacent gaps', fixture.passage.replace(' often ', ' '), /完整词/],
      ['partial word marker', fixture.passage.replace('[resear|ch]', 'x[resear|ch]'), /完整单词/],
      ['unrecognized marker', fixture.passage.replace('[sig|nals]', '[sig|]'), /10 个有效缺词/],
      ['repeated target', fixture.passage.replace('[sig|nals]', '[resear|ch]'), /不同的目标单词/],
    ];
    const count = store.activities.length;
    const balance = owner.creditBalance;
    for (const [name, passage, message] of cases) {
      packet = () => ({ choices: [{ message: { content: JSON.stringify({ ...fixture, passage }) } }] });
      const response = await app.request('/api/v1/activities/generate', {
        method: 'POST', headers: headers.get(owner.id), body: JSON.stringify(generation),
      });
      assert.equal(response.status, 502, name);
      assert.match((await response.json()).error.message, message, name);
      assert.equal(store.activities.length, count, name);
      assert.equal(store.requestLogs[0].httpStatus, 502, name);
      assert.equal(store.requestLogs[0].costUsd, 0, name);
      assert.equal(await runtimeStore.getInflight(account.id), 0, name);
    }
    for (const content of [`{"passage":"${privateSentinel}`, undefined]) {
      packet = () => ({ choices: [{ message: content ? { content } : { refusal: privateSentinel } }] });
      const response = await app.request('/api/v1/activities/generate', {
        method: 'POST', headers: headers.get(owner.id), body: JSON.stringify(generation),
      });
      assert.equal(response.status, 502);
      assert.doesNotMatch(await response.text(), new RegExp(privateSentinel));
      assert.doesNotMatch(JSON.stringify(store.requestLogs[0]), new RegExp(privateSentinel));
      assert.equal(await runtimeStore.getInflight(account.id), 0);
    }
    packet = () => ({ ...goodPacket(), choices: [{ message: { content: JSON.stringify(fixture) }, finish_reason: 'length' }] });
    await request('/activities/generate', 'POST', generation, 502);
    assert.equal(store.activities.length, count);
    assert.equal(owner.creditBalance, balance);
    packet = goodPacket;
  });

  await t.test('provider errors and blocked output are logged without charging or leaking details', async () => {
    const goodPacket = packet;
    const balance = owner.creditBalance;
    const count = store.activities.length;
    upstreamStatus = 500;
    packet = () => ({ error: { message: privateSentinel } });
    await request('/activities/generate', 'POST', generation, 502);
    assert.equal(store.requestLogs[0].httpStatus, 502);
    assert.doesNotMatch(JSON.stringify(store.requestLogs[0]), new RegExp(privateSentinel));
    assert.equal(await runtimeStore.getInflight(account.id), 0);
    upstreamStatus = 200;
    packet = () => ({ choices: [{ message: { content: 'I believe the China government should change its public policy.' } }] });
    await request('/activities/generate', 'POST', generation, 400);
    assert.equal(store.requestLogs[0].httpStatus, 400);
    assert.equal(store.requestLogs[0].errorCode, 'hfi_content_policy_blocked');
    assert.equal(store.requestLogs[0].costUsd, 0);
    assert.equal(owner.creditBalance, balance);
    assert.equal(store.activities.length, count);
    assert.equal(await runtimeStore.getInflight(account.id), 0);
    packet = goodPacket;
  });

  await t.test('attempts begin at version zero and all pre-submission responses hide answers', async () => {
    attempt = await request(`/activities/${activity.id}/attempts`, 'POST', {}, 201);
    assert.equal(attempt.version, 0);
    assert.deepEqual(attempt.responses, {});
    assertPrivate(attempt);
    assert.deepEqual(await request(`/activities/${activity.id}/attempts`, 'POST', {}), attempt);
    assert.deepEqual(await request('/activity-attempts/' + attempt.id), attempt);
    assertPrivate(await request('/activities/' + activity.id));
  });

  await t.test('batch saves validate every answer, replace state and reject stale/concurrent writers', async () => {
    const path = `/activity-attempts/${attempt.id}/responses`;
    for (const body of [
      { gapId: 'gap-1', value: 'ch' }, { responses: {}, expectedVersion: -1 }, { responses: {} },
      { responses: { 'gap-11': 'a' }, expectedVersion: 0 }, { responses: { 'gap-1': 'long' }, expectedVersion: 0 },
      { responses: { 'gap-1': '中文' }, expectedVersion: 0 }, { responses: { 'gap-1': '<' }, expectedVersion: 0 },
      { responses: { 'gap-1': 'ch' }, expectedVersion: 0, userId: peer.id },
    ]) await request(path, 'PATCH', body, 400);
    assert.equal((await request('/activity-attempts/' + attempt.id)).version, 0);
    attempt = await request(path, 'PATCH', { responses: { 'gap-1': 'CH', 'gap-2': 'als' }, expectedVersion: 0 });
    assert.equal(attempt.version, 1);
    assertPrivate(attempt);
    await request(path, 'PATCH', { responses: {}, expectedVersion: 0 }, 409);
    assert.deepEqual((await request('/activity-attempts/' + attempt.id)).responses, attempt.responses);
    attempt = await request(path, 'PATCH', { responses: {}, expectedVersion: 1 });
    assert.deepEqual(attempt.responses, {});
    assert.equal(attempt.version, 2);
    const responses = await Promise.all([{ 'gap-1': 'CH' }, { 'gap-2': 'als' }].map(values => app.request('/api/v1' + path, {
      method: 'PATCH', headers: headers.get(owner.id), body: JSON.stringify({ responses: values, expectedVersion: 2 }),
    })));
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const winner = responses.find(response => response.status === 200);
    attempt = (await winner.json()).data;
    assert.equal(attempt.version, 3);
    assert.deepEqual(await request('/activity-attempts/' + attempt.id), attempt);
    assertPrivate(attempt);
  });

  await t.test('submission checks the latest version, scores server-side and stays idempotent', async () => {
    const path = '/activity-attempts/' + attempt.id;
    await request(path + '/submit', 'POST', {}, 400);
    await request(path + '/submit', 'POST', { expectedVersion: 2 }, 409);
    assertPrivate(await request(path));
    const responses = Object.fromEntries(suffixes.map((suffix, index) => [`gap-${index + 1}`, index === 9 ? 'xxxx' : suffix.toUpperCase()]));
    attempt = await request(path + '/responses', 'PATCH', { responses, expectedVersion: 3 });
    assert.equal(attempt.version, 4);
    result = await request(path + '/submit', 'POST', { expectedVersion: 4 });
    assert.equal(result.version, 5);
    assert.equal(result.status, 'submitted');
    assert.equal(result.result.correct, 9);
    assert.equal(result.result.total, 10);
    assert.deepEqual(result.result.items.map(item => item.answer), completions);
    assert.deepEqual(result.result.items.map(item => item.explanation), fixture.explanations);
    assert.deepEqual(await request(path + '/submit', 'POST', { expectedVersion: 4 }), result);
    await request(path + '/responses', 'PATCH', { responses: {}, expectedVersion: 5 }, 409);
    assert.deepEqual(await request(path), result);
  });

  await t.test('account isolation applies to reads, writes, results, and restart', async () => {
    const path = '/activity-attempts/' + attempt.id;
    await request('/activities/' + activity.id, 'GET', undefined, 404, peer);
    await request(`/activities/${activity.id}/attempts`, 'POST', {}, 404, peer);
    await request(path, 'GET', undefined, 404, peer);
    await request(path + '/responses', 'PATCH', { responses: {}, expectedVersion: 5 }, 404, peer);
    await request(path + '/submit', 'POST', { expectedVersion: 5 }, 404, peer);
    const redo = await request(`/activities/${activity.id}/attempts`, 'POST', { restart: true }, 201);
    assert.notEqual(redo.id, attempt.id);
    assert.equal(redo.version, 0);
    assert.deepEqual(redo.responses, {});
    assertPrivate(redo);
    assert.deepEqual((await request('/activities/' + activity.id)).latestAttempt, redo);
    assert.deepEqual(await request(path), result);
    attempt = redo;
  });

  await t.test('a simultaneous save and submit cannot both use the same version', async () => {
    const path = '/activity-attempts/' + attempt.id;
    const responses = await Promise.all([
      app.request('/api/v1' + path + '/responses', { method: 'PATCH', headers: headers.get(owner.id), body: JSON.stringify({ responses: { 'gap-1': 'ch' }, expectedVersion: 0 }) }),
      app.request('/api/v1' + path + '/submit', { method: 'POST', headers: headers.get(owner.id), body: JSON.stringify({ expectedVersion: 0 }) }),
    ]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const restored = await request(path);
    assert.equal(restored.version, 1);
    if (restored.status === 'submitted') assert.equal(restored.result.correct, 0);
    else assert.deepEqual(restored.responses, { 'gap-1': 'ch' });
  });

  await t.test('legacy snapshots restore answers and results while assigning version zero', async () => {
    const pending = await request(`/activities/${activity.id}/attempts`, 'POST', { restart: true }, 201);
    await request(`/activity-attempts/${pending.id}/responses`, 'PATCH', { responses: { 'gap-1': 'ch' }, expectedVersion: 0 });
    const stored = store.activityAttempts.find(item => item.id === result.id);
    delete stored.version;
    delete store.activityAttempts.find(item => item.id === pending.id).version;
    await saveStore();
    store.activities = [];
    store.activityAttempts = [];
    await loadStore();
    const restored = await request('/activity-attempts/' + result.id);
    assert.equal(restored.version, 0);
    assert.deepEqual(restored.responses, result.responses);
    assert.deepEqual(restored.result, result.result);
    const unfinished = await request('/activity-attempts/' + pending.id);
    assert.equal(unfinished.version, 0);
    assert.equal(unfinished.status, 'in_progress');
    assert.deepEqual(unfinished.responses, { 'gap-1': 'ch' });
    assertPrivate(unfinished);
    assert.equal((await request('/activities/' + activity.id)).activity.id, activity.id);
  });
});
