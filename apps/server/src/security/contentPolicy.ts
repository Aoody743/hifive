import { inspectAssistantText, type ContentPolicyContext } from '@hfi/shared';
export { assessContentRequest, contentPolicyPrompt, contentPolicyRefusal, inspectAssistantText, type ContentPolicyContext, type PolicyReason } from '@hfi/shared';

type Packet = Record<string, unknown>;
function record(value: unknown): Packet | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Packet : undefined;
}

function visibleContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value.map(block => {
    if (typeof block === 'string') return block;
    const item = record(block);
    if (item?.type === 'refusal' && typeof item.refusal === 'string') return item.refusal;
    return (item?.type === 'text' || item?.type === 'output_text' || item?.type === 'input_text') && typeof item.text === 'string' ? item.text : '';
  }).join('');
}

function messageText(value: unknown) {
  const message = record(value);
  if (!message || (message.role && message.role !== 'assistant')) return '';
  return visibleContent(message.content) + (typeof message.refusal === 'string' ? message.refusal : '');
}

function structuredText(value: unknown, depth = 0): string {
  if (depth > 16 || value == null) return '';
  if (typeof value === 'string') {
    try { return structuredText(JSON.parse(value), depth + 1); } catch { return value; }
  }
  if (Array.isArray(value)) return value.map(item => structuredText(item, depth + 1)).join(' ');
  const object = record(value);
  return object ? Object.values(object).map(item => structuredText(item, depth + 1)).join(' ') : '';
}

function packetText(value: unknown): string {
  const packet = record(value);
  if (!packet) return '';
  const parts: string[] = [];
  if (Array.isArray(packet.choices)) for (const choiceValue of packet.choices) {
    const choice = record(choiceValue);
    parts.push(messageText(choice?.delta), messageText(choice?.message));
  }
  if (packet.type === 'message' || !packet.type) parts.push(messageText(packet));
  if (typeof packet.output_text === 'string') parts.push(packet.output_text);
  if (Array.isArray(packet.output)) for (const item of packet.output) {
    if (record(item)?.type === 'message') parts.push(messageText(item));
  }
  if (packet.type === 'content_block_start') parts.push(visibleContent([packet.content_block]));
  const delta = record(packet.delta);
  if (packet.type === 'content_block_delta' && delta?.type === 'text_delta' && typeof delta.text === 'string') parts.push(delta.text);
  if (['response.output_text.delta', 'response.refusal.delta'].includes(String(packet.type)) && typeof packet.delta === 'string') parts.push(packet.delta);
  if (packet.type === 'response.output_text.done' && typeof packet.text === 'string') parts.push(packet.text);
  if (packet.type === 'response.refusal.done' && typeof packet.refusal === 'string') parts.push(packet.refusal);
  if (packet.type === 'response.output_item.done' && record(packet.item)?.type === 'message') parts.push(messageText(packet.item));
  if (packet.response) parts.push(packetText(packet.response));
  return parts.join('');
}

function validPacketShape(packet: Packet) {
  if ('choices' in packet) {
    if (!Array.isArray(packet.choices)) return false;
    for (const value of packet.choices) {
      const choice = record(value);
      if (!choice) return false;
      for (const key of ['message', 'delta']) {
        if (choice[key] != null && !record(choice[key])) return false;
        const content = record(choice[key])?.content;
        if (content != null && typeof content !== 'string' && !Array.isArray(content)) return false;
      }
    }
  }
  if ('response' in packet && !record(packet.response)) return false;
  if ('output' in packet && !Array.isArray(packet.output)) return false;
  if ('content' in packet && packet.content != null && typeof packet.content !== 'string' && !Array.isArray(packet.content)) return false;
  return Array.isArray(packet.choices) || Array.isArray(packet.output) || typeof packet.output_text === 'string'
    || typeof packet.content === 'string' || Array.isArray(packet.content) || !!record(packet.usage) || !!packet.error
    || (typeof packet.type === 'string' && /^(?:message(?:_start|_delta|_stop)?|content_block_(?:start|delta|stop)|ping|error|response\.[\w.]+)$/u.test(packet.type));
}

// Review complete protocol frames; neither byte boundaries nor SSE line splits
// are semantic boundaries for content restrictions.
export class AssistantOutputInspector {
  text = '';
  invalid = false;
  private decoder = new TextDecoder();
  private buffer = '';
  private data: string[] = [];
  private channels = new Map<string, string>();

  constructor(private stream = true, private includeReasoning = false) {}

  push(chunk: Uint8Array) {
    this.buffer += this.decoder.decode(chunk, { stream: true });
    if (!this.stream) return;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';
    for (const line of lines) this.line(line);
  }

  private frame() {
    const raw = this.data.join('\n').trim();
    this.data = [];
    if (!raw || raw === '[DONE]') return;
    try { this.packet(JSON.parse(raw)); } catch { this.invalid = true; }
  }

  private add(key: string, value: unknown, append = true) {
    if (value == null) return;
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    this.channels.set(key, (append ? this.channels.get(key) ?? '' : '') + text);
  }

  private tools(message: unknown, prefix: string, append: boolean) {
    const value = record(message);
    if (!value) return;
    if (Array.isArray(value.tool_calls)) value.tool_calls.forEach((callValue, i) => {
      const call = record(callValue);
      const fn = record(call?.function);
      const key = `${prefix}.tool.${call?.index ?? i}`;
      this.add(`${key}.name`, fn?.name ?? call?.name, append);
      this.add(`${key}.arguments`, fn?.arguments ?? call?.input, append);
    });
    const fn = record(value.function_call);
    this.add(`${prefix}.function.name`, fn?.name, append);
    this.add(`${prefix}.function.arguments`, fn?.arguments, append);
    if (this.includeReasoning) this.add(`${prefix}.reasoning`, value.reasoning_content ?? value.reasoning, append);
    if (Array.isArray(value.content)) value.content.forEach((blockValue, i) => {
      const block = record(blockValue);
      if (['tool_use', 'server_tool_use'].includes(String(block?.type))) {
        this.add(`${prefix}.tool.${i}.name`, block?.name, append);
        this.add(`${prefix}.tool.${i}.arguments`, block?.input, append);
      }
      if (this.includeReasoning && block?.type === 'thinking') this.add(`${prefix}.thinking.${i}`, block.thinking, append);
    });
  }

  private nativeStrings(value: unknown, path = 'native', depth = 0) {
    if (depth > 24) { this.invalid = true; return; }
    if (value == null) return;
    if (typeof value === 'string') this.add(path, value);
    else if (Array.isArray(value)) value.forEach((item, index) => this.nativeStrings(item, `${path}.${index}`, depth + 1));
    else {
      const object = record(value);
      if (object) for (const [key, item] of Object.entries(object)) {
        this.add(`key.${path}.${key}`, key, false);
        this.nativeStrings(item, `${path}.${key}`, depth + 1);
      }
    }
  }

  private packet(value: unknown) {
    const packet = record(value);
    if (!packet) { this.invalid = true; return; }
    if (!validPacketShape(packet)) this.invalid = true;
    if (this.includeReasoning) this.nativeStrings(packet);
    this.text += packetText(packet);
    if (Array.isArray(packet.choices)) packet.choices.forEach((choiceValue, i) => {
      const choice = record(choiceValue);
      const key = `choice.${choice?.index ?? i}`;
      this.add(`${key}.text`, messageText(choice?.delta));
      this.add(`${key}.snapshot`, messageText(choice?.message), false);
      this.tools(choice?.delta, key, true);
      this.tools(choice?.message, key, false);
    });
    if (packet.type === 'message' || !packet.type) this.tools(packet, 'message', false);
    const block = record(packet.content_block);
    const blockKey = `block.${packet.index ?? 0}`;
    if (packet.type === 'content_block_start' && block) {
      if (['tool_use', 'server_tool_use'].includes(String(block.type))) {
        this.add(`${blockKey}.name`, block.name, false);
        // A stream's initial empty input is a placeholder, not an argument delta.
        if (record(block.input) && Object.keys(block.input as object).length) this.add(`${blockKey}.arguments`, block.input, false);
      }
      if (this.includeReasoning && block.type === 'thinking') this.add(`${blockKey}.thinking`, block.thinking, false);
    }
    const delta = record(packet.delta);
    if (packet.type === 'content_block_delta') {
      if (delta?.type === 'input_json_delta') this.add(`${blockKey}.arguments`, delta.partial_json);
      if (delta?.type === 'text_delta') this.add(`${blockKey}.text`, delta.text);
      if (this.includeReasoning && delta?.type === 'thinking_delta') this.add(`${blockKey}.thinking`, delta.thinking);
    }
    const outputKey = `output.${packet.output_index ?? packet.item_id ?? 0}`;
    if (['response.function_call_arguments.delta', 'response.custom_tool_call_input.delta'].includes(String(packet.type))) this.add(`${outputKey}.arguments`, packet.delta);
    if (['response.function_call_arguments.done', 'response.custom_tool_call_input.done'].includes(String(packet.type))) this.add(`${outputKey}.snapshot`, packet.arguments ?? packet.input, false);
    if (packet.type === 'response.output_text.delta') this.add(`${outputKey}.text`, packet.delta);
    if (this.includeReasoning && ['response.reasoning_text.delta', 'response.reasoning_summary_text.delta'].includes(String(packet.type))) this.add(`${outputKey}.reasoning`, packet.delta);
    const items = Array.isArray(packet.output) ? packet.output : packet.item ? [packet.item] : [];
    items.forEach((itemValue, i) => {
      const item = record(itemValue);
      if (['function_call', 'custom_tool_call'].includes(String(item?.type))) this.add(`snapshot.tool.${i}`, item, false);
      if (item?.type === 'message') this.tools(item, `snapshot.message.${i}`, false);
      if (this.includeReasoning && item?.type === 'reasoning') this.add(`snapshot.reasoning.${i}`, item, false);
    });
    if (packet.response) this.packet(packet.response);
  }

  private line(value: string) {
    if (!value) this.frame();
    else if (value.startsWith('event:') && value.slice(6).trim() === 'error') this.invalid = true;
    else if (value.startsWith('data:')) this.data.push(value.slice(5).replace(/^ /u, ''));
    else if (this.includeReasoning) this.add('wire.metadata', value + '\n');
  }

  finish() {
    this.buffer += this.decoder.decode();
    if (!this.stream) {
      try { this.packet(JSON.parse(this.buffer)); } catch { this.invalid = true; }
    } else {
      if (this.buffer) this.line(this.buffer);
      this.frame();
    }
    this.buffer = '';
    return this.text;
  }

  blocked(context: ContentPolicyContext) {
    if (inspectAssistantText(this.text, context)) return true;
    const channels = [...this.channels.values()];
    return channels.some(text => inspectAssistantText(text, context) || inspectAssistantText(structuredText(text), context));
  }
}
