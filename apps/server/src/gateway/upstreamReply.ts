// Delay committing a stream until the first usable event, so an upstream
// that opens HTTP 200 and then reports an error can still be replaced.
function signalOf(line: string) {
  if (line.trim() === 'event: error') return 'failed';
  if (!line.startsWith('data:')) return;
  const raw = line.slice(5).trim();
  if (!raw) return;
  if (raw === '[DONE]') return 'failed';
  let value;
  try { value = JSON.parse(raw); } catch { return 'ready'; }
  if (value?.error || ['error','response.failed','response.incomplete'].includes(value?.type)) return 'failed';
  if (['ping','message_start','response.created','response.in_progress'].includes(value?.type)) return;
  if (value?.choices?.length && value.choices.every((c:any) => c.delta?.role && !c.delta.content && !c.delta.tool_calls && !c.finish_reason)) return;
  return 'ready';
}

const replyLimit = 4 * 1024 * 1024;

async function boundedJson(response: Response, signal?: AbortSignal) {
  if (Number(response.headers.get('content-length')) > replyLimit) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Upstream response exceeds review limit');
  }
  const reader = response.body!.getReader();
  const chunks: Uint8Array[] = [];
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', cancel, { once:true });
  let size = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > replyLimit) throw new Error('Upstream response exceeds review limit');
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

export async function checkReply(response:Response, stream:boolean, signal?:AbortSignal) {
  const mime = response.headers.get('content-type') ?? '';
  if (!response.body) throw new Error('Empty upstream response');
  if (!mime.includes('text/event-stream') && (!stream || mime.includes('json'))) {
    const bytes = await boundedJson(response,signal);
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || value.error || value.status === 'failed') throw new Error('Invalid upstream response');
    return new Response(bytes, {headers:response.headers,status:response.status});
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  const decoder = new TextDecoder();
  let pending = '';
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort',cancel,{once:true});
  try {
    while (size < 65536) {
      signal?.throwIfAborted();
      const {done,value} = await reader.read();
      signal?.throwIfAborted();
      if (!done) { chunks.push(value); size += value.length; }
      if (size > replyLimit) throw new Error('Upstream response exceeds review limit');
      const lines = (pending + decoder.decode(value,{stream:!done})).split('\n');
      pending = done ? '' : lines.pop() ?? '';
      const state = lines.map(signalOf).find(Boolean);
      if (state === 'failed' || (done && !state)) throw new Error('Stream failed before content');
      if (state) break;
    }
  } catch (error) {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
    throw error;
  } finally {
    signal?.removeEventListener('abort',cancel);
  }
  return new Response(new ReadableStream({
    start(controller) { for (const chunk of chunks) controller.enqueue(chunk); },
    async pull(controller) {
      const next = await reader.read();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel(reason) { return reader.cancel(reason); },
  }), {headers:response.headers,status:response.status});
}
