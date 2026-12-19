import { DEFAULT_PLATFORM_NAME, HFI_ERROR_CODES } from '@hfi/shared';
import type { UpstreamAccountRecord, UpstreamProviderRecord } from '../db/store.js';
import { decryptSecret } from '../security/crypto.js';
import {
  buildSimulatedResponse,
  extractAuthHeaders,
  parseRetryAfterSeconds,
  type ForwardContext,
  type ForwardOutcome,
  type ProbeOutcome,
  type UpstreamAdapter,
} from './types.js';

function resolvePath(protocol: ForwardContext['ingressProtocol']): string {
  if (protocol === 'anthropic_messages') return '/messages';
  if (protocol === 'openai_responses') return '/responses';
  return '/chat/completions';
}

function lastPromptText(body: Record<string, unknown>): string {
  const msgs = body.messages;
  if (Array.isArray(msgs) && msgs.length > 0) {
    const last = msgs[msgs.length - 1] as Record<string, unknown>;
    if (typeof last?.content === 'string') return last.content;
  }
  if (typeof body.input === 'string') return body.input;
  return `Hello from ${DEFAULT_PLATFORM_NAME}`;
}

export class MagpieGatewayAdapter implements UpstreamAdapter {
  readonly kind = 'magpie_gateway' as const;

  async forward(
    provider: UpstreamProviderRecord,
    account: UpstreamAccountRecord,
    ctx: ForwardContext,
  ): Promise<ForwardOutcome> {
    if (provider.baseUrl.startsWith('mock://')) {
      const response = buildSimulatedResponse({
        traceId: ctx.traceId,
        ingressProtocol: ctx.ingressProtocol,
        model: ctx.upstreamModelId,
        userPrompt: lastPromptText(ctx.body),
        stream: ctx.stream,
        effort: ctx.effort,
      });
      return {
        ok: true,
        httpStatus: 200,
        response,
        resolvedModelId: `aws-quick/${ctx.upstreamModelId}-sim`,
      };
    }

    const providerSecret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
    const accountSecret = account.credentialsEncrypted ? decryptSecret(account.credentialsEncrypted) : '';
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...extractAuthHeaders(provider, account, providerSecret, accountSecret),
    };

    if (provider.adapterConfig.passMagpieSession !== false && ctx.sessionId) {
      headers['x-magpie-session'] = ctx.sessionId;
    }
    const effort = ctx.effort || provider.adapterConfig.defaultEffort;
    if (effort && effort !== 'off') {
      headers['x-magpie-effort'] = effort;
    }

    const payload: Record<string, unknown> = {
      ...ctx.body,
      ...(ctx.stream && resolvePath(ctx.ingressProtocol) === '/chat/completions' && !ctx.body.stream_options
        ? {stream_options: {include_usage: true}} : {}),
      model: ctx.upstreamModelId,
      stream: ctx.stream,
    };

    if (provider.adapterConfig.stripTemperature !== false) {
      delete payload.temperature;
    }

    const base = provider.baseUrl.replace(/\/$/, '');
    const targetUrl = `${base}${resolvePath(ctx.ingressProtocol)}`;

    try {
      const upstreamRes = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: ctx.signal,
      });

      if (upstreamRes.status === 413) {
        return {
          ok: false,
          httpStatus: 413,
          retryable: false,
          errorCode: HFI_ERROR_CODES.PAYLOAD_TOO_LARGE,
          errorMessage: 'Payload exceeds AWS Quick 64KB frame ceiling',
        };
      }

      if (upstreamRes.status === 429 || upstreamRes.status === 503) {
        const text = await upstreamRes.text().catch(() => '');
        const cooldownSeconds = parseRetryAfterSeconds(upstreamRes, text);
        return {
          ok: false,
          httpStatus: upstreamRes.status,
          retryable: true,
          cooldownSeconds,
          errorCode: HFI_ERROR_CODES.UPSTREAM_EXHAUSTED,
          errorMessage: `Magpie upstream ${upstreamRes.status}; cooldown ${cooldownSeconds}s`,
        };
      }

      if (!upstreamRes.ok) {
        const text = await upstreamRes.text().catch(() => '');
        return {
          ok: false,
          httpStatus: upstreamRes.status >= 500 ? 502 : upstreamRes.status,
          retryable: upstreamRes.status >= 500,
          errorCode: HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
          errorMessage: text.slice(0, 300) || `Upstream HTTP ${upstreamRes.status}`,
        };
      }

      return {
        ok: true,
        httpStatus: upstreamRes.status,
        response: upstreamRes,
        resolvedModelId: upstreamRes.headers.get('x-magpie-model') || ctx.upstreamModelId,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: 502,
        retryable: true,
        errorCode: HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
        errorMessage: err instanceof Error ? err.message : 'Magpie network request failed',
      };
    }
  }

  async listModels(provider: UpstreamProviderRecord): Promise<string[]> {
    if (provider.baseUrl.startsWith('mock://')) {
      return ['fast', 'balanced', 'smart', 'advanced'];
    }
    try {
      const secret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/models`, {
        headers: extractAuthHeaders(provider, undefined, secret),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return ['fast', 'balanced', 'smart', 'advanced'];
      const json = (await res.json()) as { data?: Array<{ id: string }> };
      const ids = (json.data ?? []).map((item) => item.id).filter(Boolean);
      return ids.length > 0 ? ids : ['fast', 'balanced', 'smart', 'advanced'];
    } catch {
      return ['fast', 'balanced', 'smart', 'advanced'];
    }
  }

  async probe(provider: UpstreamProviderRecord): Promise<ProbeOutcome> {
    const started = Date.now();
    if (provider.baseUrl.startsWith('mock://')) {
      return {
        ok: true,
        latencyMs: 18,
        httpStatus: 200,
        resolvedModelId: 'aws-quick/smart-sim',
        message: 'Simulated Magpie / AWS Quick probe healthy',
      };
    }
    try {
      const secret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/models`, {
        headers: extractAuthHeaders(provider, undefined, secret),
        signal: AbortSignal.timeout(6000),
      });
      return {
        ok: res.ok,
        latencyMs: Date.now() - started,
        httpStatus: res.status,
        message: res.ok ? 'Magpie gateway reachable (/v1/models 200)' : `Gateway returned HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        httpStatus: 502,
        message: err instanceof Error ? err.message : 'Connection refused',
      };
    }
  }
}
