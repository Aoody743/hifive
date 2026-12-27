import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeChat } from '../src/lib/chatTitle.ts';

test('a title uses a bounded exchange without the original chat session', async t => {
  let body;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    body = JSON.parse(options.body);
    return Response.json({ choices: [{ message: { content: '标题：“动量守恒与碰撞分析”' } }] });
  });
  const title = await summarizeChat('test', '请解释碰撞', '动量'.repeat(900));
  assert.equal(title, '动量守恒与碰撞分析');
  assert.equal(body.sessionId, undefined);
  assert.equal(body.messages.length, 2);
  const exchange = JSON.parse(body.messages[1].content);
  assert.equal(exchange.question, '请解释碰撞');
  assert.equal(exchange.answer.length, 800);
});

test('unusable summaries leave the saved fallback title intact', async t => {
  const replies = ['一行\n二行', '长'.repeat(100), '<think>draft</think>'];
  t.mock.method(globalThis, 'fetch', async () => {
    if (!replies.length) throw new Error('offline');
    return Response.json({ choices: [{ message: { content: replies.shift() } }] });
  });
  for (let i = 0; i < 4; i++) assert.equal(await summarizeChat('test', 'q', 'a'), undefined);
});

test('title generation refreshes an expired access token before giving up', async t => {
  let refreshed = false;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).endsWith('/api/v1/auth/refresh')) {
      refreshed = true;
      return Response.json({ ok: true, data: { accessToken: 'fresh-token' } });
    }
    if (!refreshed) return Response.json({ ok: false }, { status: 401 });
    return Response.json({ choices: [{ message: { content: '碰撞分析' } }] });
  });
  const title = await summarizeChat('test', '请解释碰撞', '动量守恒');
  assert.equal(refreshed, true);
  assert.equal(title, '碰撞分析');
});
