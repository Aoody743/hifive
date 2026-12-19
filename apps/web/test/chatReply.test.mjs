// node --import tsx --test apps/web/test/chatReply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readChatReply } from '../src/lib/chatReply.ts';

const frame = obj => 'data: ' + JSON.stringify(obj) + '\r\n\r\n';
function splitStream(s) {
  const bytes = new TextEncoder().encode(s);
  return new Response(new ReadableStream({
    start(ctrl) { for (const byte of bytes) ctrl.enqueue(Uint8Array.of(byte)); ctrl.close(); },
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}
const read = res => readChatReply(res, new AbortController().signal, () => {});

test('OpenAI and Anthropic visible text survives UTF-8 and CRLF splits, reasoning and tool blocks stay hidden', async () => {
  const text = '你好🌊';
  const ant = ': ping\r\n\r\n' + frame({ type: 'message_start' })
    + frame({ type: 'content_block_start', content_block: { type: 'text', text: '你' } })
    + frame({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hidden' } })
    + frame({ type: 'content_block_delta', delta: { type: 'text_delta', text: '好🌊' } })
    + 'event: message_stop\r\ndata: {}';
  assert.equal(await read(splitStream(ant)), text);
  const open = frame({ choices: [{ delta: { content: text } }] }) + 'data: [DONE]';
  assert.equal(await read(splitStream(open)), text);
  assert.equal(await read(Response.json({ choices: [{ message: { content: text } }] })), text);
  assert.equal(await read(Response.json({ content: [{ type: 'tool_use', text: 'hidden' }, { type: 'text', text }] })), text);
  const responses = frame({ type: 'response.output_text.delta', delta: text })
    + frame({ type: 'response.completed', response: { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] } });
  assert.equal(await read(splitStream(responses)), text);
});

test('Incomplete, failed and cancelled turns must not be committed as successful answers', async () => {
  const partial = frame({ choices: [{ delta: { content: 'partial' } }] });
  await assert.rejects(read(splitStream(partial)), /before final/);
  await assert.rejects(read(splitStream(partial + frame({ type: 'error', error: { type: 'api_error' } }))), /failed/);
  const ctrl = new AbortController();
  const promise = readChatReply(splitStream(partial + 'data: [DONE]'), ctrl.signal, () => ctrl.abort());
  await assert.rejects(promise, { name: 'AbortError' });
});

test('visible refusals and mixed text parts, never reasoning or tool results', async () => {
  assert.equal(await read(Response.json({ choices: [{ message: { content: null, refusal: 'Not available' } }] })), 'Not available');
  assert.equal(await read(Response.json({ output: [
    { type: 'reasoning', content: 'private' },
    { type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'No' }] },
  ] })), 'No');
  const wire = frame({ choices: [{ delta: { reasoning_content: 'private' } }] })
    + frame({ choices: [{ delta: { content: ['原', { type: 'text', text: '文' }, { type: 'tool_result', content: 'private' }] } }] })
    + frame({ choices: [{ finish_reason: 'stop' }] });
  assert.equal(await read(splitStream(wire)), '原文');
  const response = frame({ type: 'response.refusal.delta', delta: 'No' }) + frame({ type: 'response.completed' });
  assert.equal(await read(splitStream(response)), 'No');
  assert.equal(await read(splitStream(frame({ choices: [{ message: { content: 'Answer' }, finish_reason: 'stop' }] }))), 'Answer');
  assert.equal(await read(Response.json({ role: 'tool', content: 'private' })), '');
});

test('hidden reasoning and tool envelopes never flash in a streamed reply', async () => {
  for (const [source, expected] of [
    ['<think>private</think>Final', 'Final'],
    ['<thinking>private</thinking>Final', 'Final'],
    ['<tool_call>{"name":"sample","arguments":{"secret":"private"}}</tool_call>', ''],
  ]) {
    const wire = [...source].map(content => frame({ choices: [{ delta: { content } }] })).join('') + 'data: [DONE]';
    const shown = [];
    const result = await readChatReply(splitStream(wire), new AbortController().signal, text => shown.push(text));
    assert.equal(result, expected);
    assert.ok(shown.every(text => expected.startsWith(text)));
  }
  const md = '数值 $a < b$\n```xml\n<think>literal</think>\n```\n<div>not markup</div>';
  assert.equal(await read(Response.json({ choices: [{ message: { content: md } }] })), md);
});

test('length caps keep the answer and signal truncation; tools are not executed', async () => {
  for (const [response, text, expected] of [
    [Response.json({ choices: [{ message: { content: 'partial' }, finish_reason: 'length' }] }), 'partial', 'truncated'],
    [splitStream(frame({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'partial' } })
      + frame({ type: 'message_delta', delta: { stop_reason: 'max_tokens' } }) + frame({ type: 'message_stop' })), 'partial', 'truncated'],
    [splitStream(frame({ type: 'response.output_text.done', text: 'partial' })
      + frame({ type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } })), 'partial', 'truncated'],
    [Response.json({ choices: [{ message: { content: null, tool_calls: [{}] }, finish_reason: 'tool_calls' }] }), '', 'tool'],
    [Response.json({ content: [{ type: 'tool_use', input: { key: 'secret' } }] }), '', 'tool'],
    [Response.json({ content: [{ type: 'image', source: 'hidden' }] }), '', 'unsupported'],
  ]) {
    const notices = [];
    const result = await readChatReply(response, new AbortController().signal, () => {}, n => notices.push(n));
    assert.equal(result, text);
    assert.deepEqual(notices, [expected]);
  }
});

import { splitSources } from '../src/lib/chatSources.ts';
test('standalone Quick source lists never turn untrusted XML into HTML', () => {
  const block = '<sources>\n[Read](https://example.org/doc) [Context](mem://internal)\n</sources>';
  assert.deepEqual(splitSources('Answer\n' + block), {
    body: 'Answer', sources: [{ label: 'Read', href: 'https://example.org/doc' }, { label: 'Context' }],
  });
  for (const text of [
    'plain <sources>text</sources>', '<sources><source>src</source></sources>',
    '```html\n' + block + '\n```', '<sources>[unsafe](javascript:alert)</sources>',
    '<div onclick="x">hello</div>',
  ]) assert.deepEqual(splitSources(text), { body: text, sources: [] });
});
