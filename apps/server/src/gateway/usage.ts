import type { UsageSnapshot } from './billing.js';

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

// OpenAI reports cache hits inside input tokens. Anthropic reports them separately.
export class UsageReader {
  // Playground uses these markers to avoid treating a failed or truncated
  // 200 SSE response as a completed turn. Other ingress paths remain transparent.
  failed = false;
  completed = false;
  private decoder = new TextDecoder();
  private line = '';
  private input?: number;
  private output?: number;
  private read = 0;
  private write = 0;

  parse(text: string) {
    if (text.trim() === '[DONE]') {
      this.completed = true;
      return;
    }
    let event;
    try { event = JSON.parse(text); } catch { return; }
    if (event?.error || ['error', 'response.failed', 'response.incomplete'].includes(event?.type)) this.failed = true;
    if (event?.type === 'message_stop' || event?.type === 'response.completed' || event?.choices?.[0]?.finish_reason) {
      this.completed = true;
    }
    const usage = event?.usage ?? event?.message?.usage ?? event?.response?.usage;
    if (!usage) return;
    const cached = count(usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens);
    const input = count(usage.prompt_tokens ?? usage.input_tokens);
    if (input !== undefined) {
      this.read = count(usage.cache_read_input_tokens) ?? Math.min(input, cached ?? 0);
      this.write = count(usage.cache_creation_input_tokens) ?? 0;
      this.input = Math.max(0, input - (cached ?? 0));
    }
    this.output = count(usage.completion_tokens ?? usage.output_tokens) ?? this.output;
  }

  push(chunk: Uint8Array) {
    const lines = (this.line + this.decoder.decode(chunk, {stream:true})).split('\n');
    this.line = lines.pop() ?? '';
    for (const line of lines) if (line.startsWith('data:')) this.parse(line.slice(5));
  }

  finish(): UsageSnapshot {
    if (this.line.startsWith('data:')) this.parse(this.line.slice(5) + this.decoder.decode());
    return {
      inputTokens: this.input ?? 0,
      outputTokens: this.output ?? 0,
      cacheReadTokens: this.read,
      cacheWriteTokens: this.write,
    };
  }
}
