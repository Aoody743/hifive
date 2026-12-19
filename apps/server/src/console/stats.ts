import { Hono } from 'hono';
import { store } from '../db/store.js';
import { runtimeStore } from '../runtime/store.js';
import { jsonOk, requireAuth, type AuthContextVariables } from './middleware.js';

export const statsRouter = new Hono<{ Variables: AuthContextVariables }>();

statsRouter.get('/stats/overview', requireAuth, async (c) => {
  const user = c.get('user');
  const requested = c.req.query('range');
  const range = requested === '30d' || requested === '7d' ? requested : '24h';
  const isAdmin = (user.role === 'super_admin' || user.role === 'admin') && c.req.query('scope') !== 'mine';
  const bucketCount = range === '30d' ? 30 : range === '7d' ? 7 : 12;
  const interval = (range === '24h' ? 2 : 24) * 3600000;
  const end = Date.now();
  const start = end - bucketCount * interval;
  const logs = store.requestLogs.filter((log) => {
    const time = Date.parse(log.createdAt);
    return (isAdmin || log.userId === user.id) && time >= start && time <= end;
  });

  const totalRequests = logs.length;
  const successRequests = logs.filter((l) => l.httpStatus >= 200 && l.httpStatus < 300).length;
  const successRate = totalRequests > 0 ? Number(((successRequests / totalRequests) * 100).toFixed(1)) : 100;

  const ttftSamples = logs.map((l) => l.ttftMs).filter((v): v is number => Number.isFinite(v));
  const avgTtftMs =
    ttftSamples.length > 0 ? Math.round(ttftSamples.reduce((a, b) => a + b, 0) / ttftSamples.length) : 0;

  const pageSize = Math.min(50, Math.max(1, Math.floor(Number(c.req.query('pageSize')) || 8)));
  const page = Math.min(
    Math.ceil(totalRequests / pageSize) || 1,
    Math.max(1, Math.floor(Number(c.req.query('page')) || 1)),
  );
  let totalTokens = 0;
  const totalCostUsd = Number(logs.reduce((sum, l) => sum + l.costUsd, 0).toFixed(6));

  const trendSeries = Array.from({ length: bucketCount }, (_, i) => ({
    bucket: `${(bucketCount - i) * (range === '24h' ? 2 : 1)}${range === '24h' ? '小时前' : '天前'}`,
    requests: 0,
    tokens: 0,
    costUsd: 0,
  }));

  const byModelMap = new Map<string, { model: string; requests: number; tokens: number; costUsd: number }>();
  for (const log of logs) {
    const tokens = log.inputTokens + log.outputTokens + log.cacheReadTokens + log.cacheWriteTokens;
    totalTokens += tokens;
    const index = Math.floor((Date.parse(log.createdAt) - start) / interval);
    const bucket = trendSeries[Math.min(index, bucketCount - 1)]!;
    bucket.requests++;
    bucket.tokens += tokens;
    bucket.costUsd = Number((bucket.costUsd + log.costUsd).toFixed(6));
    const cur = byModelMap.get(log.publicModelId) ?? {
      model: log.publicModelId,
      requests: 0,
      tokens: 0,
      costUsd: 0,
    };
    cur.requests += 1;
    cur.tokens += tokens;
    cur.costUsd = Number((cur.costUsd + log.costUsd).toFixed(6));
    byModelMap.set(log.publicModelId, cur);
  }

  let upstreamSummary: {
    activeProviders: number;
    healthyAccounts: number;
    cooldownAccounts: number;
    totalSlots: number;
    inflightSlots: number;
    accounts: Array<{
      id: string;
      label: string;
      providerName: string;
      kind: string;
      healthStatus: string;
      inflight: number;
      maxConcurrency: number;
      cooldownUntil: string | null;
    }>;
  } | null = null;

  if (isAdmin) {
    const accountsWithState = await Promise.all(
      store.accounts.map(async (acc) => {
        const provider = store.providers.find((p) => p.id === acc.providerId);
        const inflight = await runtimeStore.getInflight(acc.id);
        const cd = await runtimeStore.getCooldown(acc.id);
        const isCooldown =
          Boolean(cd) || (acc.cooldownUntil !== null && Date.parse(acc.cooldownUntil) > Date.now());
        return {
          id: acc.id,
          label: acc.label,
          providerName: provider?.name ?? 'Unknown',
          kind: provider?.kind ?? 'custom_http',
          healthStatus: isCooldown ? 'cooldown' : acc.healthStatus,
          inflight,
          maxConcurrency: acc.maxConcurrency,
          cooldownUntil: cd?.resetsAt ?? acc.cooldownUntil,
        };
      }),
    );

    upstreamSummary = {
      activeProviders: store.providers.filter((p) => p.status === 'active').length,
      healthyAccounts: accountsWithState.filter((a) => a.healthStatus === 'healthy').length,
      cooldownAccounts: accountsWithState.filter((a) => a.healthStatus === 'cooldown').length,
      totalSlots: accountsWithState
        .filter((a) => a.healthStatus === 'healthy')
        .reduce((s, a) => s + a.maxConcurrency, 0),
      inflightSlots: accountsWithState.reduce((s, a) => s + a.inflight, 0),
      accounts: accountsWithState,
    };
  }

  return jsonOk(
    c,
    {
      range,
      partial: isAdmin
      ? Object.values(store.lastEvictedRequest).some((time) => time >= start)
      : (store.lastEvictedRequest[user.id] ?? 0) >= start,
      kpis: {
        totalRequests,
        successRate,
        avgTtftMs,
        ttftSamples: ttftSamples.length,
        totalTokens,
        totalCostUsd,
        creditBalance: Number(user.creditBalance.toFixed(4)),
        activeKeys: store.apiKeys.filter((k) => k.userId === user.id && k.status === 'active').length,
      },
      trendSeries,
      modelBreakdown: Array.from(byModelMap.values()),
      upstreamSummary,
      recentLogs: logs.slice((page - 1) * pageSize, page * pageSize),
    },
    { page, pageSize, total: totalRequests },
  );
});
