import { DEFAULT_PLATFORM_NAME, HFI_ERROR_CODES, type AdapterKind } from '@hfi/shared';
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

export class OpenAICompatAdapter implements UpstreamAdapter {
  readonly kind: AdapterKind;

  constructor(kind: AdapterKind = 'openai_compat') {
    this.kind = kind;
  }

  async forward(
    provider: UpstreamProviderRecord,
    account: UpstreamAccountRecord,
    ctx: ForwardContext,
  ): Promise<ForwardOutcome> {
    if (provider.baseUrl.startsWith('mock://')) {
      return {
        ok: true,
        httpStatus: 200,
        response: buildSimulatedResponse({
          traceId: ctx.traceId,
          ingressProtocol: ctx.ingressProtocol,
          model: ctx.upstreamModelId,
          userPrompt: 'Simulated OpenAI-compat request',
          stream: ctx.stream,
          effort: ctx.effort,
        }),
        resolvedModelId: ctx.upstreamModelId,
      };
    }

    const providerSecret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
    const accountSecret = account.credentialsEncrypted ? decryptSecret(account.credentialsEncrypted) : '';
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...extractAuthHeaders(provider, account, providerSecret, accountSecret),
    };

    if (this.kind === 'openrouter') {
      headers['http-referer'] = 'https://hfi.local';
      headers['x-title'] = DEFAULT_PLATFORM_NAME;
    }

    const endpoint =
      ctx.ingressProtocol === 'openai_responses' ? '/responses' : '/chat/completions';

    const payload: Record<string, unknown> = {
      ...ctx.body,
      ...(ctx.stream && endpoint === '/chat/completions' && !ctx.body.stream_options
        ? {stream_options: {include_usage: true}} : {}),
      model: ctx.upstreamModelId,
      stream: ctx.stream,
    };

    try {
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: ctx.signal,
      });

      if (res.status === 429 || res.status === 503) {
        const text = await res.text().catch(() => '');
        const cooldownSeconds = parseRetryAfterSeconds(res, text);
        return {
          ok: false,
          httpStatus: res.status,
          retryable: true,
          cooldownSeconds,
          errorCode: HFI_ERROR_CODES.UPSTREAM_EXHAUSTED,
          errorMessage: `Upstream rate limited (${res.status})`,
        };
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          ok: false,
          httpStatus: res.status >= 500 ? 502 : res.status,
          retryable: res.status >= 500,
          errorCode: HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
          errorMessage: text.slice(0, 300) || `HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        httpStatus: res.status,
        response: res,
        resolvedModelId: ctx.upstreamModelId,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: 502,
        retryable: true,
        errorCode: HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY,
        errorMessage: err instanceof Error ? err.message : 'Upstream connection error',
      };
    }
  }

  async listModels(provider: UpstreamProviderRecord): Promise<string[]> {
    try {
      const secret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/models`, {
        headers: extractAuthHeaders(provider, undefined, secret),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return provider.discoveredModels;
      const json = (await res.json()) as { data?: Array<{ id: string }> };
      const ids = (json.data ?? []).map((m) => m.id).filter(Boolean);
      return ids.length > 0 ? ids : provider.discoveredModels;
    } catch {
      return provider.discoveredModels;
    }
  }

  async probe(provider: UpstreamProviderRecord): Promise<ProbeOutcome> {
    const started = Date.now();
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
        message: res.ok ? `${this.kind} reachable` : `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        httpStatus: 502,
        message: err instanceof Error ? err.message : 'Probe failed',
      };
    }
  }
}
