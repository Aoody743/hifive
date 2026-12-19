// The selected route can change on fallback. Decode the actual wire protocol,
// never treating a thinking block, tool arguments or tool results as an answer.
type Block = { type?: string; text?: string; refusal?: string };
type Content = string | (Block | string)[];
type Message = { role?: string; content?: Content; refusal?: string; tool_calls?: unknown[]; function_call?: unknown };
type Item = Message & { type?: string };
type Packet = Item & {
  error?: unknown;
  status?: string;
  content_block?: Block;
  delta?: (Block & { stop_reason?: string }) | string;
  choices?: { message?: Message; delta?: Message; finish_reason?: string | null }[];
  output?: Item[];
  output_text?: string;
  response?: Packet;
  item?: Item;
  stop_reason?: string;
  incomplete_details?: { reason?: string };
  text?: string;
};

export type ReplyNotice = 'truncated' | 'tool' | 'unsupported' | 'filtered';

function visible(content?: Content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(b => {
    if (typeof b === 'string') return b;
    if (b?.type === 'refusal' && typeof b.refusal === 'string') return b.refusal;
    return (b?.type === 'text' || b?.type === 'output_text') && typeof b.text === 'string' ? b.text : '';
  }).join('');
}

function messageText(message?: Message) {
  if (!message || (message.role && message.role !== 'assistant')) return '';
  return visible(message.content) || (typeof message.refusal === 'string' ? message.refusal : '');
}

function replyText(packet: Packet) {
  const choice = packet.choices?.[0];
  if (choice) return messageText(choice.message);
  if (packet.type === 'message' || !packet.type) {
    const text = messageText(packet);
    if (text) return text;
  }
  if (typeof packet.output_text === 'string') return packet.output_text;
  return (packet.output ?? []).filter(item => item.type === 'message').map(messageText).join('');
}

// Some compatible relays inline a leading reasoning block in the content field.
// Hold incomplete prefixes as well, so a split opening tag cannot flash on screen.
// Code examples, ordinary HTML and tags elsewhere are always literal text.
function answerOnly(raw: string, streaming: boolean) {
  const head = raw.trimStart();
  for (const tag of ['think', 'thinking']) {
    const open = '<' + tag + '>';
    if (streaming && open.startsWith(head)) return '';
    if (!head.startsWith(open)) continue;
    const close = '</' + tag + '>';
    const end = head.indexOf(close, open.length);
    return end < 0 ? '' : head.slice(end + close.length).replace(/^\r?\n/, '');
  }
  return raw;
}

export async function readChatReply(
  res: Response,
  signal: AbortSignal,
  onText: (text: string) => void,
  onNotice?: (notice: ReplyNotice) => void,
) {
  signal.throwIfAborted();
  let notice: ReplyNotice | undefined;
  let raw = '';
  let shown = '';
  function inspect(packet: Packet, type = packet.type) {
    const choice = packet.choices?.[0];
    const delta = typeof packet.delta === 'object' ? packet.delta : undefined;
    const reason = choice?.finish_reason ?? packet.stop_reason ?? delta?.stop_reason ?? packet.incomplete_details?.reason;
    if (packet.error || type === 'error' || type === 'response.failed' || packet.status === 'failed') {
      throw new TypeError('Upstream reply failed');
    }
    if (['length', 'max_tokens', 'max_output_tokens', 'model_context_window_exceeded'].includes(reason ?? '')) {
      notice = 'truncated';
    } else if (reason === 'content_filter' || reason === 'refusal') {
      notice = 'filtered';
    } else if (type === 'response.incomplete' || packet.status === 'incomplete') {
      throw new TypeError('Incomplete response');
    }
    const message = choice?.delta ?? choice?.message;
    const tools = ['tool_use', 'tool_result', 'server_tool_use', 'function_call', 'function_call_output'];
    if (reason === 'tool_calls' || tools.includes(reason ?? '') || message?.tool_calls?.length || message?.function_call
      || tools.includes(packet.content_block?.type ?? '') || tools.includes(packet.item?.type ?? '')
      || packet.output?.some(b => tools.includes(b.type ?? ''))
      || (Array.isArray(packet.content) && packet.content.some(b => typeof b === 'object' && tools.includes(b?.type ?? '')))) {
      notice ??= 'tool';
    }
  }
  function publish(streaming: boolean) {
    let text = answerOnly(raw, streaming);
    // A text-only Quick relay may emit the entire client tool envelope as
    // its answer. Never mistake it for an action or expose the arguments.
    const candidate = text.trim();
    if (streaming && candidate && ('<tool_call>'.startsWith(candidate)
      || (candidate.startsWith('<tool_call>') && !candidate.endsWith('</tool_call>')))) return;
    if (candidate.startsWith('<tool_call>') && candidate.endsWith('</tool_call>')) {
      try {
        const call = JSON.parse(candidate.slice(11, -12));
        if (typeof call?.name === 'string' && call.arguments !== undefined) {
          notice = 'tool';
          text = '';
        }
      } catch { /* Literal examples stay literal. */ }
    }
    if (text && text !== shown) onText(text);
    shown = text;
  }
  function finish() {
    signal.throwIfAborted();
    publish(false);
    if (!shown.trim()) notice ??= 'unsupported';
    if (notice) onNotice?.(notice);
    return shown.trim() ? shown : '';
  }

  if (!res.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    const packet: Packet = await res.json();
    signal.throwIfAborted();
    inspect(packet);
    raw = replyText(packet);
    return finish();
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = '';
  let data: string[] = [];
  let complete = false;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });

  function frame() {
    const payload = data.join('\n').trim();
    const name = event;
    data = [];
    event = '';
    if (!payload) return;
    if (payload === '[DONE]') { complete = true; return; }
    const packet: Packet = JSON.parse(payload);
    const type = packet.type ?? name;
    const finalResponse = type === 'response.completed' || type === 'response.incomplete';
    inspect(finalResponse && packet.response ? packet.response : packet, type);
    const choice = packet.choices?.[0];
    let delta = messageText(choice?.delta);
    if (type === 'content_block_start' && packet.content_block) delta = visible([packet.content_block]);
    if (type === 'content_block_delta' && typeof packet.delta === 'object' && packet.delta?.type === 'text_delta') {
      delta = packet.delta.text ?? '';
    }
    if ((type === 'response.output_text.delta' || type === 'response.refusal.delta') && typeof packet.delta === 'string') {
      delta = packet.delta;
    }
    if (delta) raw += delta;
    // Terminal snapshots repeat preceding deltas; use them only as a fallback.
    if (!raw && choice?.message) raw = messageText(choice.message);
    if (!raw && type === 'response.output_text.done' && typeof packet.text === 'string') raw = packet.text;
    if (!raw && type === 'response.refusal.done' && typeof packet.refusal === 'string') raw = packet.refusal;
    if (!raw && type === 'response.output_item.done' && packet.item?.type === 'message') raw = messageText(packet.item);
    if (finalResponse && packet.response) raw = replyText(packet.response) || raw;
    if (raw) publish(true);
    if (type === 'message_stop' || finalResponse || choice?.finish_reason) complete = true;
  }

  function line(value: string) {
    if (!value) frame();
    else if (value.startsWith('event:')) event = value.slice(6).trim();
    else if (value.startsWith('data:')) data.push(value.slice(5).replace(/^ /, ''));
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const part of lines) line(part);
      if (done) break;
    }
    if (buffer) line(buffer);
    frame();
    if (!complete) throw new TypeError('Stream ended before final event');
    return finish();
  } catch (err) {
    cancel();
    throw err;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
