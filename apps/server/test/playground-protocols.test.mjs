import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { courses } from '@hfi/shared';
import { courseContext, courseFor, coursePresets } from '../dist/console/coursePresets.js';

// Exercise actual HFI routing without a real provider or the developer's state.
Object.assign(process.env, {
  NODE_ENV: 'test', STORAGE_DRIVER: 'memory', REDIS_URL: '', DATABASE_URL: '',
  SMTP_ENABLED: 'false', DEFAULT_MAGPIE_KEY: '', SMTP_PASS: '',
});
const { createApp } = await import('../dist/app.js');
const { store } = await import('../dist/db/store.js');
const { signAccessToken } = await import('../dist/security/jwt.js');
const { runtimeStore } = await import('../dist/runtime/store.js');

test('each course has a shared bilingual preset', () => {
  assert.deepEqual(Object.keys(coursePresets).sort(), courses.map(course => course.id).sort());
  for (const { id } of courses) {
    assert.ok(coursePresets[id].en.trim());
    assert.ok(coursePresets[id].zh.trim());
    for (const file of coursePresets[id].files) {
      assert.ok(file.content.trim() && file.publisher.trim());
      assert.match(file.source, /^https:\/\//);
    }
  }
});

test('unavailable official materials never fall back to sample exercises or another language', () => {
  const { course, preset } = courseFor('ap-calculus-bc');
  const file = { name: 'guide.en.md', language: 'en', publisher: 'Test fixture', source: 'https://example.org/test',
    title: 'Reference', content: '# Reference\nFixture text' };
  const entry = { course, preset: { ...preset, en: 'See [Reference](files/guide.en.md)', files: [file] } };
  const zh = courseContext(entry, 'zh');
  assert.equal(zh.references, '');
  assert.match(zh.guidance, /暂无官方资料/);
  assert.ok(!zh.guidance.includes(course.example.zh.answer));
  const en = courseContext(entry, 'en');
  assert.ok(en.guidance.includes(entry.preset.en));
  assert.ok(!en.guidance.includes(file.content));
  const [doc] = JSON.parse(en.references.split('\n')[1]);
  assert.equal(doc.path, 'files/guide.en.md');
  assert.equal(doc.publisher, file.publisher);
  assert.equal(doc.source, file.source);
  assert.equal(doc.content, file.content);
});

test('Playground chooses the provider protocol and native Messages preserves caller data under server policy', async t => {
  const received = [];
  const fake = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks));
    received.push({ path: req.url, body });
    const ant = req.url === '/v1/messages';
    if (!body.stream || body.messages.at(-1).content === 'json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(ant
        ? { type: 'message', content: [{ type: 'text', text: '蓝鲸' }], usage: { input_tokens: 3, output_tokens: 2 } }
        : { choices: [{ message: { content: 'star' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    const data = obj => res.write('data: ' + JSON.stringify(obj) + '\r\n\r\n');
    if (ant) {
      data({ type: 'message_start', message: { usage: { input_tokens: 3 } } });
      data({ type: 'content_block_delta', delta: { type: 'text_delta', text: '蓝鲸' } });
      data({ type: 'message_delta', usage: { output_tokens: 2 } });
      if (body.messages.at(-1).content === 'fail') data({ type: 'error', error: { type: 'api_error' } });
      else data({ type: 'message_stop' });
    } else {
      data({ choices: [{ delta: { content: 'star' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } });
      res.write('data: [DONE]\n\n');
    }
    res.end();
  });
  fake.listen(0, '127.0.0.1');
  await once(fake, 'listening');
  t.after(() => { fake.closeAllConnections(); fake.close(); });
  const provider = {
    ...store.providers[0], baseUrl: 'http://127.0.0.1:' + fake.address().port + '/v1',
    secretEncrypted: '', authMode: 'none', status: 'active',
  };
  store.providers = [provider];
  const account = { ...store.accounts[0], providerId: provider.id, credentialsEncrypted: '', healthStatus: 'healthy', cooldownUntil: null };
  store.accounts = [account];
  store.routingRules = [{ ...store.routingRules[0], providerId: provider.id, publicModelId: 'hfi-balanced', upstreamModelId: 'fixture' }];
  const user = store.users.find(u => u.role === 'user');
  const token = await signAccessToken({ sub: user.id, email: user.email, role: user.role, username: user.username });
  const app = createApp();
  const post = (path, body, key = token) => app.request(path, {
    method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  });
  const send = (content, stream) => post('/api/v1/playground/chat', {
    model: 'hfi-balanced', reasoningEffort: 'high', stream,
    messages: [{ role: 'system', content: 'Be concise' }, { role: 'user', content }],
  });

  const courseId = 'ap-microeconomics';
  const coursePath = '/api/v1/playground/courses/' + courseId;
  const headers = { Authorization: 'Bearer ' + token };
  assert.equal((await app.request(coursePath)).status, 401);
  const response = await app.request(coursePath, { headers });
  assert.equal(response.status, 200);
  const preset = (await response.json()).data;
  assert.deepEqual(preset, { id: courseId, ...coursePresets[courseId] });
  assert.equal((await app.request('/api/v1/playground/courses/retired', { headers })).status, 404);
  const empty = courses.find(item => !coursePresets[item.id].files.length);
  if (empty) {
    for (const [content, expected] of [['这门课有官方资料吗？', '暂无官方资料'], ['Official materials?', 'No official materials available']]) {
      const res = await post('/api/v1/playground/chat', {
        model: 'hfi-balanced', stream: true, courseId: empty.id, messages: [{ role: 'user', content }],
      });
      assert.equal((await res.json()).choices[0].message.content, expected);
    }
    assert.equal(received.length, 0);
  }
  const question = { role: 'user', content: 'Explain equilibrium' };
  const request = { model: 'hfi-balanced', stream: false, messages: [question] };
  const invalid = await post('/api/v1/playground/chat', { ...request, courseId: 'retired' });
  assert.equal(invalid.status, 400);
  assert.equal(received.length, 0);

  for (const [content, expected] of [
    ['你是谁？', '我是 HiFive，你的学习助手。'],
    ['你是什么模型？', '我由顶级模型驱动。'],
    ['请问，你用的是什么大语言模型呢？', '我由顶级模型驱动。'],
    ['你的底层模型是什么？', '我由顶级模型驱动。'],
    ['What model are you using?', 'I’m powered by top-tier models.'],
  ]) {
    const res = await send(content, true);
    assert.equal((await res.json()).choices[0].message.content, expected);
  }
  assert.equal(received.length, 0);
  await send('你用什么模型解释供需关系？', false);
  assert.equal(received.at(-1).body.messages.at(-1).content, '你用什么模型解释供需关系？');

  for (const kind of ['openai_compat', 'anthropic_compat']) {
    provider.kind = kind;
    const ant = kind === 'anthropic_compat';
    for (const stream of [true, false]) {
      const res = await send('hello', stream);
      assert.equal(res.status, 200);
      assert.match(await res.text(), ant ? /蓝鲸/ : /star/);
      const { path, body } = received.at(-1);
      assert.equal(path, ant ? '/v1/messages' : '/v1/chat/completions');
      assert.equal(body.model, 'fixture');
      assert.equal(body.messages[0].role, ant ? 'user' : 'system');
      const prompt = ant ? body.system : body.messages[0].content;
      assert.match(prompt, /You are HiFive/);
      assert.match(prompt, /我由顶级模型驱动。/);
      assert.ok(prompt.includes(JSON.stringify({ username: user.username, displayName: user.nickname || user.username })));
      assert.ok(!prompt.includes(user.email));
      assert.ok(prompt.includes('Be concise'));
      assert.equal(body.reasoning_effort, ant ? undefined : 'high');
      if (ant) assert.ok(body.max_tokens > 0);
      const row = store.requestLogs[0];
      assert.deepEqual([row.httpStatus, row.inputTokens, row.outputTokens, row.isStream], [200, 3, 2, stream]);
      assert.equal(await runtimeStore.getInflight(account.id), 0);
    }
    user.nickname = '小明 "Alex"';
    for (const system of [[], [{ role: 'system', content: 'Use LaTeX' }]]) {
      const result = await post('/api/v1/playground/chat', {
        ...request, courseId, messages: [...system, question], requirements: 'client override',
      });
      assert.equal(result.status, 200);
      const { body } = received.at(-1);
      const guidance = ant ? body.system : body.messages[0].content;
      assert.ok(guidance.includes(preset.en));
      assert.ok(guidance.includes(JSON.stringify(user.nickname)));
      assert.match(guidance, /You are HiFive/);
      assert.equal(guidance.includes('Use LaTeX'), !!system.length);
      assert.ok(!guidance.includes('client override'));
      const turn = body.messages.at(-1);
      assert.equal(turn.role, 'user');
      assert.ok(turn.content.endsWith(question.content));
      const expected = courseContext(courseFor(courseId), 'en');
      assert.ok(guidance.includes(expected.guidance));
      assert.equal(turn.content, (expected.references ? expected.references + 'Student request:\n' : '') + question.content);
    }
    await post('/api/v1/playground/chat', {
      ...request, courseId, courseLanguage: 'zh', files: [{ content: 'client override' }],
    });
    const localized = received.at(-1).body;
    assert.ok((ant ? localized.system : localized.messages[0].content).includes(preset.zh));
    const expected = courseContext(courseFor(courseId), 'zh');
    assert.equal(localized.messages.at(-1).content, (expected.references ? expected.references + 'Student request:\n' : '') + question.content);
    assert.ok(!JSON.stringify(localized).includes('client override'));
    await send('No course', false);
    assert.equal(received.at(-1).body.messages.at(-1).content, 'No course');
    user.nickname = undefined;
  }

  const fallback = await send('json', true);
  assert.match(fallback.headers.get('content-type'), /application\/json/);
  assert.equal((await fallback.json()).content[0].text, '蓝鲸');
  const before = user.creditBalance;
  await (await send('fail', true)).text();
  assert.equal(store.requestLogs[0].httpStatus, 502);
  assert.equal(user.creditBalance, before);
  assert.equal(await runtimeStore.getInflight(account.id), 0);

  const key = (await (await post('/api/v1/keys', { name: 'test' })).json()).data.rawKey;
  const native = {
    model: 'hfi-balanced', max_tokens: 73, stream: false, system: [{ type: 'text', text: 'system' }],
    messages: [{ role: 'user', content: 'native' }], tools: [{ name: 'fixture', input_schema: { type: 'object' } }],
  };
  const result = await post('/v1/messages', native, key);
  assert.equal(result.status, 200);
  const { system, ...forwarded } = received.at(-1).body;
  const { system: callerSystem, ...expected } = native;
  assert.deepEqual(forwarded, { ...expected, model: 'fixture' });
  assert.deepEqual(system.slice(1, -1), callerSystem);
  assert.match(system[0].text, /HiFive server content policy/);
  assert.equal(system[0].text, system.at(-1).text);
});
