import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export interface RuntimeStore {
  readonly mode: 'memory' | 'redis';
  incrementRpm(keyId: string, limit: number): Promise<{ allowed: boolean; count: number }>;
  incrementTpm(keyId: string, tokens: number): Promise<number>;
  acquireAccountSlot(accountId: string, maxConcurrency: number): Promise<boolean>;
  releaseAccountSlot(accountId: string): Promise<void>;
  getInflight(accountId: string): Promise<number>;
  setCooldown(accountId: string, ttlSeconds: number, reason: string): Promise<void>;
  getCooldown(accountId: string): Promise<{ reason: string; resetsAt: string } | null>;
  clearCooldown(accountId: string): Promise<void>;
  getSessionAffinity(sessionKey: string): Promise<string | null>;
  setSessionAffinity(sessionKey: string, accountId: string, ttlSeconds?: number): Promise<void>;
  checkAndSetEmailCooldown(email: string, ip: string): Promise<{ allowed: boolean; retryAfterSec: number }>;
  close(): Promise<void>;
}

class MemoryRuntimeStore implements RuntimeStore {
  readonly mode = 'memory' as const;
  private rpm = new Map<string, { count: number; expiresAt: number }>();
  private tpm = new Map<string, { count: number; expiresAt: number }>();
  private inflight = new Map<string, number>();
  private cooldowns = new Map<string, { reason: string; resetsAt: string; expiresAt: number }>();
  private affinity = new Map<string, { accountId: string; expiresAt: number }>();
  private emailCooldowns = new Map<string, number>();

  async incrementRpm(keyId: string, limit: number): Promise<{ allowed: boolean; count: number }> {
    const minuteBucket = Math.floor(Date.now() / 60_000);
    const key = `${keyId}:${minuteBucket}`;
    const now = Date.now();
    const cur = this.rpm.get(key);
    const next = !cur || cur.expiresAt <= now ? 1 : cur.count + 1;
    this.rpm.set(key, { count: next, expiresAt: (minuteBucket + 2) * 60_000 });
    return { allowed: next <= limit, count: next };
  }

  async incrementTpm(keyId: string, tokens: number): Promise<number> {
    const minuteBucket = Math.floor(Date.now() / 60_000);
    const key = `${keyId}:${minuteBucket}`;
    const now = Date.now();
    const cur = this.tpm.get(key);
    const next = !cur || cur.expiresAt <= now ? tokens : cur.count + tokens;
    this.tpm.set(key, { count: next, expiresAt: (minuteBucket + 2) * 60_000 });
    return next;
  }

  async acquireAccountSlot(accountId: string, maxConcurrency: number): Promise<boolean> {
    const cur = this.inflight.get(accountId) ?? 0;
    if (cur >= maxConcurrency) {
      return false;
    }
    this.inflight.set(accountId, cur + 1);
    return true;
  }

  async releaseAccountSlot(accountId: string): Promise<void> {
    const cur = this.inflight.get(accountId) ?? 0;
    if (cur <= 1) {
      this.inflight.delete(accountId);
    } else {
      this.inflight.set(accountId, cur - 1);
    }
  }

  async getInflight(accountId: string): Promise<number> {
    return this.inflight.get(accountId) ?? 0;
  }

  async setCooldown(accountId: string, ttlSeconds: number, reason: string): Promise<void> {
    const ttl = Math.max(5, ttlSeconds);
    const expiresAt = Date.now() + ttl * 1000;
    this.cooldowns.set(accountId, {
      reason,
      resetsAt: new Date(expiresAt).toISOString(),
      expiresAt,
    });
  }

  async getCooldown(accountId: string): Promise<{ reason: string; resetsAt: string } | null> {
    const item = this.cooldowns.get(accountId);
    if (!item) return null;
    if (item.expiresAt <= Date.now()) {
      this.cooldowns.delete(accountId);
      return null;
    }
    return { reason: item.reason, resetsAt: item.resetsAt };
  }

  async clearCooldown(accountId: string): Promise<void> {
    this.cooldowns.delete(accountId);
  }

  async getSessionAffinity(sessionKey: string): Promise<string | null> {
    const item = this.affinity.get(sessionKey);
    if (!item) return null;
    if (item.expiresAt <= Date.now()) {
      this.affinity.delete(sessionKey);
      return null;
    }
    return item.accountId;
  }

  async setSessionAffinity(sessionKey: string, accountId: string, ttlSeconds = 1800): Promise<void> {
    this.affinity.set(sessionKey, {
      accountId,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async checkAndSetEmailCooldown(email: string, ip: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
    const now = Date.now();
    const mailKey = `mail:${email.toLowerCase()}`;
    const until = this.emailCooldowns.get(mailKey);
    if (until && until > now) {
      return { allowed: false, retryAfterSec: Math.ceil((until - now) / 1000) };
    }
    const ipKey = `ip:${ip}`;
    const ipUntil = this.emailCooldowns.get(ipKey);
    if (ipUntil && ipUntil > now) {
      // Allow up to 1 request per 5s from same IP in dev
      return { allowed: false, retryAfterSec: Math.ceil((ipUntil - now) / 1000) };
    }
    this.emailCooldowns.set(mailKey, now + 60_000);
    this.emailCooldowns.set(ipKey, now + 5_000);
    return { allowed: true, retryAfterSec: 0 };
  }

  async close(): Promise<void> {
    this.rpm.clear();
    this.tpm.clear();
    this.inflight.clear();
  }
}

class RedisRuntimeStore implements RuntimeStore {
  readonly mode = 'redis' as const;
  private redis: Redis;

  constructor(url: string) {
    this.redis = new Redis(url, { maxRetriesPerRequest: 2 });
  }

  async incrementRpm(keyId: string, limit: number): Promise<{ allowed: boolean; count: number }> {
    const minute = Math.floor(Date.now() / 60_000);
    const key = `hfi:rl:rpm:${keyId}:${minute}`;
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 120);
    return { allowed: count <= limit, count };
  }

  async incrementTpm(keyId: string, tokens: number): Promise<number> {
    const minute = Math.floor(Date.now() / 60_000);
    const key = `hfi:rl:tpm:${keyId}:${minute}`;
    const count = await this.redis.incrby(key, tokens);
    await this.redis.expire(key, 120);
    return count;
  }

  async acquireAccountSlot(accountId: string, maxConcurrency: number): Promise<boolean> {
    const key = `hfi:acct:inflight:${accountId}`;
    const lua = `
      local cur = tonumber(redis.call("GET", KEYS[1]) or "0")
      if cur >= tonumber(ARGV[1]) then return 0 end
      local next = redis.call("INCR", KEYS[1])
      redis.call("EXPIRE", KEYS[1], 300)
      return 1
    `;
    const res = await this.redis.eval(lua, 1, key, String(maxConcurrency));
    return res === 1;
  }

  async releaseAccountSlot(accountId: string): Promise<void> {
    const key = `hfi:acct:inflight:${accountId}`;
    const lua = `
      local cur = tonumber(redis.call("GET", KEYS[1]) or "0")
      if cur <= 1 then redis.call("DEL", KEYS[1]) else redis.call("DECR", KEYS[1]) end
      return 1
    `;
    await this.redis.eval(lua, 1, key);
  }

  async getInflight(accountId: string): Promise<number> {
    const val = await this.redis.get(`hfi:acct:inflight:${accountId}`);
    return val ? Number(val) : 0;
  }

  async setCooldown(accountId: string, ttlSeconds: number, reason: string): Promise<void> {
    const ttl = Math.max(5, ttlSeconds);
    const resetsAt = new Date(Date.now() + ttl * 1000).toISOString();
    await this.redis.setex(`hfi:acct:cooldown:${accountId}`, ttl, JSON.stringify({ reason, resetsAt }));
  }

  async getCooldown(accountId: string): Promise<{ reason: string; resetsAt: string } | null> {
    const raw = await this.redis.get(`hfi:acct:cooldown:${accountId}`);
    return raw ? (JSON.parse(raw) as { reason: string; resetsAt: string }) : null;
  }

  async clearCooldown(accountId: string): Promise<void> {
    await this.redis.del(`hfi:acct:cooldown:${accountId}`);
  }

  async getSessionAffinity(sessionKey: string): Promise<string | null> {
    return this.redis.get(`hfi:sess:affinity:${sessionKey}`);
  }

  async setSessionAffinity(sessionKey: string, accountId: string, ttlSeconds = 1800): Promise<void> {
    await this.redis.setex(`hfi:sess:affinity:${sessionKey}`, ttlSeconds, accountId);
  }

  async checkAndSetEmailCooldown(email: string, ip: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
    const mailKey = `hfi:mail:cooldown:${email.toLowerCase()}`;
    const ttl = await this.redis.ttl(mailKey);
    if (ttl > 0) return { allowed: false, retryAfterSec: ttl };
    const ipKey = `hfi:mail:ip:${ip}`;
    const ipCount = await this.redis.incr(ipKey);
    if (ipCount === 1) await this.redis.expire(ipKey, 3600);
    if (ipCount > 30) return { allowed: false, retryAfterSec: 120 };
    await this.redis.setex(mailKey, 60, '1');
    return { allowed: true, retryAfterSec: 0 };
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

export const runtimeStore: RuntimeStore = env.REDIS_URL
  ? new RedisRuntimeStore(env.REDIS_URL)
  : new MemoryRuntimeStore();
