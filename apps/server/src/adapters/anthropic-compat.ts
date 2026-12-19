import { HFI_ERROR_CODES } from '@hfi/shared';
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

export class AnthropicCompatAdapter implements UpstreamAdapter {
  readonly kind = 'anthropic_compat' as const;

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
          userPrompt: 'Simulated Anthropic request',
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
      'anthropic-version': provider.adapterConfig.anthropicVersion || '2023-06-01',
      ...extractAuthHeaders(provider, account, providerSecret, accountSecret),
    };

    // Only translate the console's validated text turns. Native /v1/messages
    // callers own their system blocks, tools, thinking and token budget.
    const payload: Record<string, unknown> = { ...ctx.body, model: ctx.upstreamModelId, stream: ctx.stream };
    if (ctx.ingressProtocol === 'playground') {
      const turns = ctx.body.messages as { role: string; content: string }[];
      const system = turns.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
      if (system) payload.system = system;
      payload.messages = turns.filter(m => m.role !== 'system');
      payload.max_tokens = 4096;
      delete payload.reasoning_effort;
    }

    try {
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/messages`, {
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
          errorMessage: `Anthropic rate limit (${res.status})`,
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
        errorMessage: err instanceof Error ? err.message : 'Anthropic network failure',
      };
    }
  }

  async listModels(provider: UpstreamProviderRecord): Promise<string[]> {
    return provider.discoveredModels.length > 0
      ? provider.discoveredModels
      : ['claude-sonnet-4-6', 'claude-opus-4-6'];
  }

  async probe(provider: UpstreamProviderRecord): Promise<ProbeOutcome> {
    const started = Date.now();
    try {
      const secret = provider.secretEncrypted ? decryptSecret(provider.secretEncrypted) : '';
      const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/models`, {
        headers: {
          'anthropic-version': provider.adapterConfig.anthropicVersion || '2023-06-01',
          ...extractAuthHeaders(provider, undefined, secret),
        },
        signal: AbortSignal.timeout(6000),
      });
      return {
        ok: res.status < 500,
        latencyMs: Date.now() - started,
        httpStatus: res.status,
        message: res.ok ? 'Anthropic endpoint reachable' : `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        httpStatus: 502,
        message: err instanceof Error ? err.message : 'Connection failed',
      };
    }
  }
}
