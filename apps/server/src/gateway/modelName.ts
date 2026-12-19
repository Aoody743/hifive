// Only rewrite protocol metadata. Generated text and tool arguments are opaque.
export function publicResponse(text: string, id: string) {
  let event;
  try { event = JSON.parse(text); } catch { return text; }
  for (const item of [event, event?.message, event?.response]) {
    if (item && typeof item.model === 'string') item.model = id;
  }
  return JSON.stringify(event);
}

export function publicEvents(id: string) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = '';
  function rewrite(line: string) {
    if (!line.startsWith('data:')) return line;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return line;
    return 'data: ' + publicResponse(payload, id) + (line.endsWith('\r') ? '\r' : '');
  }
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const lines = (pending + decoder.decode(chunk, { stream: true })).split('\n');
      pending = lines.pop() ?? '';
      if (lines.length) controller.enqueue(encoder.encode(lines.map(rewrite).join('\n') + '\n'));
    },
    flush(controller) {
      pending += decoder.decode();
      if (pending) controller.enqueue(encoder.encode(rewrite(pending)));
    },
  });
}
