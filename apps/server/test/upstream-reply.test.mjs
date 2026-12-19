import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../dist/gateway/upstreamReply.js';

test('upstream JSON preflight preserves split UTF-8 and rejects invalid replies', async () => {
  const text = JSON.stringify({ choices: [{ message: { content: '中文图示' } }] });
  const response = new Response(new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), { headers: { 'content-type': 'application/json' } });
  assert.equal(await (await checkReply(response, false)).text(), text);
  for (const body of ['invalid', 'null', '{"error":{"message":"upstream failure"}}']) {
    await assert.rejects(checkReply(new Response(body, { headers: { 'content-type': 'application/json' } }), false));
  }
});

test('oversized upstream JSON is cancelled before the entire body is buffered', async () => {
  let cancelled = false;
  let reads = 0;
  const response = new Response(new ReadableStream({
    pull(controller) {
      reads++;
      controller.enqueue(new Uint8Array(65536).fill(32));
    },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'application/json' } });
  await assert.rejects(checkReply(response, false), /exceeds review limit/);
  assert.equal(cancelled, true);
  assert.ok(reads <= 66);

  let declaredCancelled = false;
  const declared = new Response(new ReadableStream({ cancel() { declaredCancelled = true; } }), {
    headers: { 'content-type': 'application/json', 'content-length': String(4 * 1024 * 1024 + 1) },
  });
  await assert.rejects(checkReply(declared, true), /exceeds review limit/);
  assert.equal(declaredCancelled, true);
});

test('upstream preflight cancellation interrupts pending JSON and SSE reads', async () => {
  for(const stream of [false,true]) {
    let cancelled=false;
    const controller=new AbortController();
    const response=new Response(new ReadableStream({cancel(){cancelled=true;}}),{
      headers:{'content-type':stream?'text/event-stream':'application/json'},
    });
    const pending=checkReply(response,stream,controller.signal);
    controller.abort();
    await assert.rejects(pending,{name:'AbortError'});
    assert.equal(cancelled,true);
    assert.equal(response.body.locked,false);
  }
});
