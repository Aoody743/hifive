import {
  store,
  type ApiKeyRecord,
  type RequestLogRecord,
  type UserRecord,
  type VirtualModelRecord,
} from '../db/store.js';

export interface UsageSnapshot {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export function calculateCostUsd(model: VirtualModelRecord | undefined, usage: UsageSnapshot): number {
  if (!model) return 0;
  const inputCost = (usage.inputTokens / 1_000_000) * model.inputPricePer1m;
  const outputCost = (usage.outputTokens / 1_000_000) * model.outputPricePer1m;
  const cacheReadCost = (usage.cacheReadTokens / 1_000_000) * model.cacheReadPricePer1m;
  const cacheWriteCost = (usage.cacheWriteTokens / 1_000_000) * model.cacheWritePricePer1m;
  return Number((inputCost + outputCost + cacheReadCost + cacheWriteCost).toFixed(6));
}

export function settleUsageAndLog(params: {
  traceId: string;
  user: UserRecord;
  apiKey?: ApiKeyRecord;
  providerId: string | null;
  providerName: string | null;
  accountId: string | null;
  accountLabel: string | null;
  ingressProtocol: RequestLogRecord['ingressProtocol'];
  publicModelId: string;
  upstreamModelId: string | null;
  resolvedModelId: string | null;
  isStream: boolean;
  httpStatus: number;
  ttftMs: number | null;
  durationMs: number;
  retryCount: number;
  usage: UsageSnapshot;
  model?: VirtualModelRecord;
  errorCode?: string | null;
  errorMessage?: string | null;
  clientIp: string;
}): RequestLogRecord {
  const costUsd = params.httpStatus >= 200 && params.httpStatus < 300
    ? calculateCostUsd(params.model, params.usage)
    : 0;

  if (params.apiKey) params.apiKey.lastUsedAt = new Date().toISOString();

  const logEntry: RequestLogRecord = {
    id: store.nextLogId(),
    traceId: params.traceId,
    userId: params.user.id,
    apiKeyId: params.apiKey?.id ?? '00000000-0000-0000-0000-000000000000',
    keyPrefix: params.apiKey?.keyPrefix ?? 'playground',
    providerId: params.providerId,
    providerName: params.providerName,
    accountId: params.accountId,
    accountLabel: params.accountLabel,
    ingressProtocol: params.ingressProtocol,
    publicModelId: params.publicModelId,
    upstreamModelId: params.upstreamModelId,
    resolvedModelId: params.resolvedModelId,
    isStream: params.isStream,
    httpStatus: params.httpStatus,
    ttftMs: params.ttftMs,
    durationMs: params.durationMs,
    retryCount: params.retryCount,
    inputTokens: params.usage.inputTokens,
    outputTokens: params.usage.outputTokens,
    cacheReadTokens: params.usage.cacheReadTokens,
    cacheWriteTokens: params.usage.cacheWriteTokens,
    costUsd,
    errorCode: params.errorCode ?? null,
    errorMessage: params.errorMessage ?? null,
    clientIp: params.clientIp,
    createdAt: new Date().toISOString(),
  };

  store.requestLogs.unshift(logEntry);
  const cutoff = Date.now() - store.systemSettings.logRetentionDays * 86_400_000;
  while (store.requestLogs.length && Date.parse(store.requestLogs.at(-1)!.createdAt) < cutoff) {
    const entry = store.requestLogs.pop()!;
    store.lastEvictedRequest[entry.userId] = Date.parse(entry.createdAt);
  }
  return logEntry;
}
