import { checkReply } from './upstreamReply.js';
import { HFI_ERROR_CODES } from '@hfi/shared';
import { getAdapter } from '../adapters/registry.js';
import type { ForwardContext, ForwardOutcome } from '../adapters/types.js';
import {
  store,
  type RoutingRuleRecord,
  type UpstreamAccountRecord,
  type UpstreamProviderRecord,
} from '../db/store.js';
import { runtimeStore } from '../runtime/store.js';

export interface DispatchedAttempt {
  outcome: ForwardOutcome;
  provider?: UpstreamProviderRecord;
  account?: UpstreamAccountRecord;
  rule?: RoutingRuleRecord;
  retryCount: number;
  releaseSlot: () => Promise<void>;
}

interface CandidateSlot {
  rule: RoutingRuleRecord;
  provider: UpstreamProviderRecord;
  account: UpstreamAccountRecord;
  inflight: number;
  stickyMatch: boolean;
}

// Smooth weighted round robin counts rules, never the number of accounts behind them.
// Each process keeps independent chat and API cycles. Changes reset only the affected group.
const cycles = new Map<string, { signature:string; scores:number[] }>();

function ordered(group: CandidateSlot[], key:string) {
  const buckets = new Map<string, CandidateSlot[]>();
  for (const slot of group) {
    const bucket = buckets.get(slot.rule.id) ?? [];
    bucket.push(slot);
    buckets.set(slot.rule.id,bucket);
  }
  const lists = [...buckets.values()];
  if (lists.length > 1 && lists.some(([s])=>s.rule.strategy === 'weighted_rr')) {
    lists.sort(([a],[b])=>a.rule.id.localeCompare(b.rule.id));
    const signature = JSON.stringify(lists.map(([s])=>[s.rule.id,s.rule.weight]));
    let cycle = cycles.get(key);
    if (cycle?.signature !== signature) {
      cycle = {signature,scores:lists.map(()=>0)};
      cycles.set(key,cycle);
    }
    const {scores} = cycle;
    let total = 0;
    let best = 0;
    for (const [i,[s]] of lists.entries()) {
      total += s.rule.weight;
      scores[i] += s.rule.weight;
      if (scores[i] > scores[best]) best = i;
    }
    scores[best] -= total;
    lists.unshift(...lists.splice(best,1));
  }
  // Try a different model before retrying the same rule on another account.
  return lists.flatMap((list, index)=>list.map((slot,round)=>({slot,index,round})))
    .sort((a,b)=>a.round-b.round || a.index-b.index).map(x=>x.slot);
}

export async function dispatchWithScheduler(params: {
  publicModelId: string;
  ctx: Omit<ForwardContext, 'upstreamModelId'>;
}): Promise<DispatchedAttempt> {
  const scope = params.ctx.ingressProtocol === 'playground' ? 'chat' : 'api';
  const rules = store.routingRules
    .filter(r => !r.scope || r.scope === 'both' || r.scope === scope)
    .filter((r) => r.enabled && r.publicModelId === params.publicModelId)
    .sort((a, b) => Number(a.isFallback) - Number(b.isFallback) || a.priority - b.priority);

  const stickyAccountId = params.ctx.sessionId
    ? await runtimeStore.getSessionAffinity(params.ctx.sessionId)
    : null;

  const candidates: CandidateSlot[] = [];

  for (const rule of rules) {
    const provider = store.providers.find((p) => p.id === rule.providerId && p.status === 'active');
    if (!provider) continue;

    const accounts = store.accounts.filter(
      (a) => a.providerId === provider.id && a.healthStatus !== 'disabled' && a.healthStatus !== 'exhausted',
    );

    for (const account of accounts) {
      if (account.cooldownUntil && Date.parse(account.cooldownUntil) > Date.now()) {
        continue;
      }
      const runtimeCooldown = await runtimeStore.getCooldown(account.id);
      if (runtimeCooldown || await runtimeStore.getCooldown(JSON.stringify([account.id,rule.upstreamModelId]))) continue;

      const inflight = await runtimeStore.getInflight(account.id);
      if (inflight >= account.maxConcurrency) continue;
      candidates.push({
        rule,
        provider,
        account,
        inflight,
        stickyMatch: stickyAccountId === account.id,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.rule.isFallback !== b.rule.isFallback) {
      return Number(a.rule.isFallback) - Number(b.rule.isFallback);
    }
    if (a.rule.priority !== b.rule.priority) {
      return a.rule.priority - b.rule.priority;
    }
    if (a.stickyMatch !== b.stickyMatch) {
      return a.stickyMatch ? -1 : 1;
    }
    if (a.account.priority !== b.account.priority) {
      return a.account.priority - b.account.priority;
    }
    return a.inflight - b.inflight;
  });

  if (candidates.length === 0) {
    return {
      outcome: {
        ok: false,
        httpStatus: 503,
        errorCode: HFI_ERROR_CODES.NO_HEALTHY_UPSTREAM,
        errorMessage: `No healthy upstream accounts available for model "${params.publicModelId}"`,
      },
      retryCount: 0,
      releaseSlot: async () => {},
    };
  }

  const groups = new Map<string,CandidateSlot[]>();
  for (const slot of candidates) {
    const key = JSON.stringify([scope,params.publicModelId,slot.rule.isFallback,slot.rule.priority]);
    const group = groups.get(key) ?? [];
    group.push(slot);
    groups.set(key,group);
  }
  let attempts = 0;
  let lastOutcome: ForwardOutcome | null = null;
  let lastCandidate: CandidateSlot | undefined;

  for (const [key,group] of groups) {
    for (const candidate of ordered(group,key)) {
      if (params.ctx.signal.aborted) break;
      const acquired = await runtimeStore.acquireAccountSlot(
        candidate.account.id,
        candidate.account.maxConcurrency,
      );
      if (!acquired) {
        continue;
      }

      attempts++;
      const controller = new AbortController();
      const timer = setTimeout(()=>controller.abort(),candidate.provider.adapterConfig.timeoutMs || 120000);
      const attemptSignal = AbortSignal.any([controller.signal,params.ctx.signal]);
      let outcome: ForwardOutcome;
      try {
        outcome = await getAdapter(candidate.provider.kind).forward(candidate.provider, candidate.account, {
          ...params.ctx,
          signal:attemptSignal,
          upstreamModelId: candidate.rule.upstreamModelId,
        });
        if (outcome.ok) {
          if (!outcome.response) throw new Error('Missing response');
          outcome.response = await checkReply(outcome.response,params.ctx.stream,attemptSignal);
        }
      } catch {
        const cancelled = params.ctx.signal.aborted;
        const httpStatus = cancelled ? params.ctx.signal.reason?.name === 'TimeoutError' ? 504 : 499
          : controller.signal.aborted ? 504 : 502;
        outcome = {ok:false,httpStatus,
          errorMessage:'Upstream did not return a usable response', retryable:!cancelled};
      } finally {
        clearTimeout(timer);
      }

      if (outcome.ok) {
        if (params.ctx.sessionId) {
          await runtimeStore.setSessionAffinity(params.ctx.sessionId, candidate.account.id, 1800);
        }
        return {
          outcome,
          provider: candidate.provider,
          account: candidate.account,
          rule: candidate.rule,
          retryCount: attempts - 1,
          releaseSlot: () => runtimeStore.releaseAccountSlot(candidate.account.id),
        };
      }

      await runtimeStore.releaseAccountSlot(candidate.account.id);
      lastOutcome = outcome;
      lastCandidate = candidate;

      if (outcome.httpStatus === 429 || outcome.httpStatus === 503) {
        const ttl = outcome.cooldownSeconds ?? 180;
        // A single gateway credential can serve several independently limited models.
        const shared = store.routingRules.some(r => r.enabled && r.providerId === candidate.provider.id &&
          r.upstreamModelId !== candidate.rule.upstreamModelId);
        const bucket = shared ? JSON.stringify([candidate.account.id,candidate.rule.upstreamModelId]) : candidate.account.id;
        await runtimeStore.setCooldown(bucket, ttl, outcome.errorMessage ?? 'HTTP 429');
        if (shared) continue;
        candidate.account.healthStatus = 'cooldown';
        candidate.account.cooldownUntil = new Date(Date.now() + ttl * 1000).toISOString();
        candidate.account.lastError = outcome.errorMessage ?? 'Rate limited';
      }

      if (params.ctx.signal.aborted) break;
    }
  }

  return {
    outcome: lastOutcome ?? {
      ok: false,
      httpStatus: 503,
      errorCode: HFI_ERROR_CODES.NO_HEALTHY_UPSTREAM,
      errorMessage: 'All candidate accounts are at maxConcurrency or cooling down',
    },
    provider: lastCandidate?.provider,
    account: lastCandidate?.account,
    rule: lastCandidate?.rule,
    retryCount: Math.max(0, attempts - 1),
    releaseSlot: async () => {},
  };
}
