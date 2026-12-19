import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  createAccountSchema,
  createProviderSchema,
  HFI_ERROR_CODES,
  updateAccountSchema,
  updateProviderSchema,
} from '@hfi/shared';
import { getAdapter, listAdapterDefinitions } from '../adapters/registry.js';
import { store } from '../db/store.js';
import { runtimeStore } from '../runtime/store.js';
import { encryptSecret } from '../security/crypto.js';
import {
  jsonErr,
  jsonOk,
  recordAudit,
  requireAuth,
  requireRole,
  type AuthContextVariables,
} from './middleware.js';

export const providersRouter = new Hono<{ Variables: AuthContextVariables }>();

function sanitizeProvider(p: (typeof store.providers)[number]) {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    baseUrl: p.baseUrl,
    adminUrl: p.adminUrl,
    authMode: p.authMode,
    hasSecret: Boolean(p.secretEncrypted),
    adapterConfig: p.adapterConfig,
    status: p.status,
    discoveredModels: p.discoveredModels,
    lastSyncAt: p.lastSyncAt,
    createdAt: p.createdAt,
  };
}

providersRouter.use('/admin/adapters*', requireAuth, requireRole('super_admin', 'admin'));
providersRouter.use('/admin/providers*', requireAuth, requireRole('super_admin', 'admin'));
providersRouter.use('/admin/accounts*', requireAuth, requireRole('super_admin', 'admin'));

providersRouter.get('/admin/adapters', (c) => {
  return jsonOk(c, listAdapterDefinitions());
});

providersRouter.get('/admin/providers', (c) => {
  return jsonOk(c, store.providers.map(sanitizeProvider));
});

providersRouter.post('/admin/providers', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = createProviderSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid provider');
  }

  const record = {
    id: crypto.randomUUID(),
    name: parsed.data.name,
    kind: parsed.data.kind,
    baseUrl: parsed.data.baseUrl,
    adminUrl: parsed.data.adminUrl || '',
    authMode: parsed.data.authMode,
    secretEncrypted: parsed.data.secret ? encryptSecret(parsed.data.secret) : '',
    adapterConfig: parsed.data.adapterConfig ?? {},
    status: 'active' as const,
    discoveredModels: [],
    lastSyncAt: null,
    createdAt: new Date().toISOString(),
  };

  store.providers.unshift(record);
  recordAudit(c, user, 'provider.create', 'upstream_provider', record.id, {
    name: record.name,
    kind: record.kind,
    baseUrl: record.baseUrl,
  });

  return jsonOk(c, sanitizeProvider(record), undefined, 201);
});

providersRouter.patch('/admin/providers/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const provider = store.providers.find((p) => p.id === id);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');

  const body = await c.req.json().catch(() => null);
  const parsed = updateProviderSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid update');
  }

  if (parsed.data.name !== undefined) provider.name = parsed.data.name;
  if (parsed.data.kind !== undefined) provider.kind = parsed.data.kind;
  if (parsed.data.baseUrl !== undefined) provider.baseUrl = parsed.data.baseUrl;
  if (parsed.data.adminUrl !== undefined) provider.adminUrl = parsed.data.adminUrl;
  if (parsed.data.authMode !== undefined) provider.authMode = parsed.data.authMode;
  if (parsed.data.status !== undefined) provider.status = parsed.data.status;
  if (parsed.data.adapterConfig !== undefined) {
    provider.adapterConfig = { ...provider.adapterConfig, ...parsed.data.adapterConfig };
  }
  if (parsed.data.secret) {
    provider.secretEncrypted = encryptSecret(parsed.data.secret);
  }

  recordAudit(c, user, 'provider.update', 'upstream_provider', provider.id, { name: provider.name });
  return jsonOk(c, sanitizeProvider(provider));
});

providersRouter.delete('/admin/providers/:id', (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const idx = store.providers.findIndex((p) => p.id === id);
  if (idx === -1) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');
  store.providers.splice(idx, 1);
  store.accounts = store.accounts.filter((a) => a.providerId !== id);
  recordAudit(c, user, 'provider.delete', 'upstream_provider', id, {});
  return jsonOk(c, { deleted: true });
});

providersRouter.post('/admin/providers/:id/sync', async (c) => {
  const id = c.req.param('id');
  const provider = store.providers.find((p) => p.id === id);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');
  const adapter = getAdapter(provider.kind);
  const models = await adapter.listModels(provider);
  provider.discoveredModels = models;
  provider.lastSyncAt = new Date().toISOString();
  return jsonOk(c, { provider: sanitizeProvider(provider), discoveredModels: models });
});

providersRouter.post('/admin/providers/:id/test', async (c) => {
  const id = c.req.param('id');
  const provider = store.providers.find((p) => p.id === id);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');
  const adapter = getAdapter(provider.kind);
  const result = await adapter.probe(provider);
  return jsonOk(c, result);
});

providersRouter.get('/admin/accounts', async (c) => {
  const providerId = c.req.query('providerId');
  const filtered = providerId ? store.accounts.filter((a) => a.providerId === providerId) : store.accounts;
  const rows = await Promise.all(
    filtered.map(async (acc) => {
      const inflight = await runtimeStore.getInflight(acc.id);
      const cd = await runtimeStore.getCooldown(acc.id);
      const activeCooldown =
        cd !== null || (acc.cooldownUntil !== null && Date.parse(acc.cooldownUntil) > Date.now());
      return {
        id: acc.id,
        providerId: acc.providerId,
        label: acc.label,
        hasCredential: Boolean(acc.credentialsEncrypted),
        weight: acc.weight,
        priority: acc.priority,
        maxConcurrency: acc.maxConcurrency,
        rpmLimit: acc.rpmLimit,
        healthStatus: activeCooldown ? 'cooldown' : acc.healthStatus,
        cooldownUntil: cd?.resetsAt ?? acc.cooldownUntil,
        lastError: acc.lastError,
        note: acc.note,
        inflight,
        createdAt: acc.createdAt,
      };
    }),
  );
  return jsonOk(c, rows);
});

providersRouter.post('/admin/accounts', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = createAccountSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid account');
  }
  const provider = store.providers.find((p) => p.id === parsed.data.providerId);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '所属 Provider 不存在');

  const record = {
    id: crypto.randomUUID(),
    providerId: parsed.data.providerId,
    label: parsed.data.label,
    credentialsEncrypted: parsed.data.credential ? encryptSecret(parsed.data.credential) : '',
    weight: parsed.data.weight,
    priority: parsed.data.priority,
    maxConcurrency: parsed.data.maxConcurrency,
    rpmLimit: parsed.data.rpmLimit ?? null,
    healthStatus: 'healthy' as const,
    cooldownUntil: null,
    lastError: null,
    note: parsed.data.note ?? '',
    createdAt: new Date().toISOString(),
  };
  store.accounts.unshift(record);
  recordAudit(c, user, 'account.create', 'upstream_account', record.id, {
    label: record.label,
    providerId: record.providerId,
  });
  return jsonOk(c, record, undefined, 201);
});

providersRouter.patch('/admin/accounts/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const account = store.accounts.find((a) => a.id === id);
  if (!account) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Account 不存在');

  const body = await c.req.json().catch(() => null);
  const parsed = updateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid update');
  }

  if (parsed.data.label !== undefined) account.label = parsed.data.label;
  if (parsed.data.weight !== undefined) account.weight = parsed.data.weight;
  if (parsed.data.priority !== undefined) account.priority = parsed.data.priority;
  if (parsed.data.maxConcurrency !== undefined) account.maxConcurrency = parsed.data.maxConcurrency;
  if (parsed.data.healthStatus !== undefined) account.healthStatus = parsed.data.healthStatus;
  if (parsed.data.note !== undefined) account.note = parsed.data.note;
  if (parsed.data.credential) account.credentialsEncrypted = encryptSecret(parsed.data.credential);

  recordAudit(c, user, 'account.update', 'upstream_account', account.id, { label: account.label });
  return jsonOk(c, account);
});

providersRouter.delete('/admin/accounts/:id', (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const idx = store.accounts.findIndex((a) => a.id === id);
  if (idx === -1) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Account 不存在');
  store.accounts.splice(idx, 1);
  recordAudit(c, user, 'account.delete', 'upstream_account', id, {});
  return jsonOk(c, { deleted: true });
});

providersRouter.post('/admin/accounts/:id/reset-cooldown', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const account = store.accounts.find((a) => a.id === id);
  if (!account) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Account 不存在');

  await runtimeStore.clearCooldown(account.id);
  account.healthStatus = 'healthy';
  account.cooldownUntil = null;
  account.lastError = null;
  recordAudit(c, user, 'account.reset_cooldown', 'upstream_account', account.id, { label: account.label });
  return jsonOk(c, { reset: true, account });
});

providersRouter.post('/admin/accounts/:id/test', async (c) => {
  const id = c.req.param('id');
  const account = store.accounts.find((a) => a.id === id);
  if (!account) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Account 不存在');
  const provider = store.providers.find((p) => p.id === account.providerId);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');
  const adapter = getAdapter(provider.kind);
  const probe = await adapter.probe(provider, account);
  return jsonOk(c, probe);
});
