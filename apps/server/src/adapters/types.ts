import { DEFAULT_PLATFORM_NAME, type AdapterKind } from '@hfi/shared';
import type { UpstreamAccountRecord, UpstreamProviderRecord } from '../db/store.js';

export type IngressProtocol = 'openai_chat' | 'openai_responses' | 'anthropic_messages' | 'playground';

export interface ForwardContext {
  traceId: string;
  ingressProtocol: IngressProtocol;
  upstreamModelId: string;
  body: Record<string, unknown>;
  stream: boolean;
  sessionId?: string;
  effort?: string;
  signal: AbortSignal;
}

export interface ForwardOutcome {
  ok: boolean;
  httpStatus: number;
  response?: Response;
  retryable?: boolean;
  cooldownSeconds?: number;
  resolvedModelId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ProbeOutcome {
  ok: boolean;
  latencyMs: number;
  httpStatus: number;
  resolvedModelId?: string;
  message: string;
}

export interface UpstreamAdapter {
  readonly kind: AdapterKind;
  forward(
    provider: UpstreamProviderRecord,
    account: UpstreamAccountRecord,
    ctx: ForwardContext,
  ): Promise<ForwardOutcome>;
  listModels(provider: UpstreamProviderRecord): Promise<string[]>;
  probe(provider: UpstreamProviderRecord, account?: UpstreamAccountRecord): Promise<ProbeOutcome>;
}

export function extractAuthHeaders(
  provider: UpstreamProviderRecord,
  _account?: UpstreamAccountRecord,
  providerSecret?: string,
  accountSecret?: string,
): Record<string, string> {
  const token = accountSecret || providerSecret || '';
  const headers: Record<string, string> = {};
  if (token) {
    if (provider.authMode === 'x-api-key') {
      headers['x-api-key'] = token;
    } else if (provider.authMode === 'bearer') {
      headers['authorization'] = `Bearer ${token}`;
    } else if (provider.authMode === 'custom_header') {
      headers['x-proxy-token'] = token;
    }
  }
  if (provider.adapterConfig.customHeaders) {
    for (const [k, v] of Object.entries(provider.adapterConfig.customHeaders)) {
      headers[k] = v;
    }
  }
  return headers;
}

export function parseRetryAfterSeconds(res: Response, bodyText?: string): number {
  const header = res.headers.get('retry-after');
  if (header) {
    const num = Number(header);
    if (!Number.isNaN(num) && num > 0) return Math.ceil(num);
    const parsedDate = Date.parse(header);
    if (!Number.isNaN(parsedDate)) {
      return Math.max(10, Math.ceil((parsedDate - Date.now()) / 1000));
    }
  }
  if (bodyText) {
    const match = bodyText.match(/retry[-_ ]?after["']?\s*[:=]\s*(\d+)/i);
    if (match) return Number(match[1]);
  }
  return 180;
}

export function buildSimulatedResponse(params: {
  traceId: string;
  ingressProtocol: IngressProtocol;
  model: string;
  userPrompt: string;
  stream: boolean;
  effort?: string;
}): Response {
  const { traceId, ingressProtocol, model, userPrompt, stream, effort } = params;
  const reply = ingressProtocol === 'playground'
    ? '已收到你的消息。这里是演示模式，暂时无法回答问题。请联系管理员开通 AI 对话。'
    : `[${DEFAULT_PLATFORM_NAME} Simulated AWS Quick · ${model}${effort ? ` / effort=${effort}` : ''}] 已接收请求：「${userPrompt.slice(
    0,
    80,
  )}」。当前为内置模拟通道响应；当配置真实 Linux Magpie (127.0.0.1:3425) 或其他上游后，将直接透明流式转发至真实模型引擎。`;

  if (stream) {
    const encoder = new TextEncoder();
    const chunks = reply.match(/.{1,14}/g) ?? [reply];
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        if (ingressProtocol === 'anthropic_messages') {
          controller.enqueue(
            encoder.encode(
              `event: message_start\ndata: ${JSON.stringify({
                type: 'message_start',
                message: { id: `msg_${traceId}`, model, usage: { input_tokens: 42, output_tokens: 0 } },
              })}\n\n`,
            ),
          );
          for (const part of chunks) {
            await new Promise((r) => setTimeout(r, 25));
            controller.enqueue(
              encoder.encode(
                `event: content_block_delta\ndata: ${JSON.stringify({
                  type: 'content_block_delta',
                  index: 0,
                  delta: { type: 'text_delta', text: part },
                })}\n\n`,
              ),
            );
          }
          controller.enqueue(
            encoder.encode(
              `event: message_delta\ndata: ${JSON.stringify({
                type: 'message_delta',
                usage: { output_tokens: Math.max(24, reply.length) },
              })}\n\n`,
            ),
          );
          controller.enqueue(encoder.encode('event: message_stop\ndata: {"type":"message_stop"}\n\n'));
        } else {
          for (const part of chunks) {
            await new Promise((r) => setTimeout(r, 25));
            const payload = {
              id: `chatcmpl_${traceId}`,
              object: 'chat.completion.chunk',
              created: Math.floor(Date.now() / 1000),
              model,
              choices: [{ index: 0, delta: { content: part }, finish_reason: null }],
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          }
          const finalPayload = {
            id: `chatcmpl_${traceId}`,
            object: 'chat.completion.chunk',
            created: Math.floor(Date.now() / 1000),
            model,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 42, completion_tokens: Math.max(24, reply.length), total_tokens: 42 + reply.length },
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalPayload)}\n\n`));
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        }
        controller.close();
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-hfi-resolved-model': `aws-quick/${model}-sim`,
      },
    });
  }

  if (ingressProtocol === 'anthropic_messages') {
    return Response.json(
      {
        id: `msg_${traceId}`,
        type: 'message',
        role: 'assistant',
        model,
        content: [{ type: 'text', text: reply }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 42, output_tokens: Math.max(24, reply.length) },
      },
      { headers: { 'x-hfi-resolved-model': `aws-quick/${model}-sim` } },
    );
  }

  return Response.json(
    {
      id: `chatcmpl_${traceId}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: reply },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 42, completion_tokens: Math.max(24, reply.length), total_tokens: 42 + reply.length },
    },
    { headers: { 'x-hfi-resolved-model': `aws-quick/${model}-sim` } },
  );
}
