import crypto from 'node:crypto';
import { Hono } from 'hono';
import { createApiKeySchema, HFI_ERROR_CODES, updateApiKeySchema } from '@hfi/shared';
import { store } from '../db/store.js';
import { mailService } from '../mail/smtp.js';
import { generateApiKey } from '../security/hash.js';
import {
  jsonErr,
  jsonOk,
  recordAudit,
  requireAuth,
  type AuthContextVariables,
} from './middleware.js';

export const keysRouter = new Hono<{ Variables: AuthContextVariables }>();

function sanitizeKey(k: (typeof store.apiKeys)[number]) {
  return {
    id: k.id,
    userId: k.userId,
    name: k.name,
    keyPrefix: k.keyPrefix,
    status: k.status,
    rpmLimit: k.rpmLimit,
    tpmLimit: k.tpmLimit,
    allowedModels: k.allowedModels,
    expiresAt: k.expiresAt,
    lastUsedAt: k.lastUsedAt,
    createdAt: k.createdAt,
  };
}

keysRouter.get('/keys', requireAuth, (c) => {
  const user = c.get('user');
  const rows = store.apiKeys
    .filter((k) => k.userId === user.id)
    .map(sanitizeKey);
  return jsonOk(c, rows, { total: rows.length });
});

keysRouter.post('/keys', requireAuth, async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid key input');
  }

  const generated = generateApiKey();
  const record = {
    id: crypto.randomUUID(),
    userId: user.id,
    name: parsed.data.name,
    keyPrefix: generated.keyPrefix,
    keyHash: generated.keyHash,
    status: 'active' as const,
    quotaLimit: null,
    quotaUsed: 0,
    rpmLimit: parsed.data.rpmLimit,
    tpmLimit: parsed.data.tpmLimit,
    allowedModels: parsed.data.allowedModels,
    expiresAt: parsed.data.expiresAt ?? null,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };

  store.apiKeys.unshift(record);
  recordAudit(c, user, 'api_key.create', 'api_key', record.id, {
    name: record.name,
    keyPrefix: record.keyPrefix,
  });

  void mailService.sendTemplate({
    language: c.req.header('Accept-Language'),
    toEmail: user.email,
    templateKey: 'security_alert',
    vars: {
      email: user.email,
      detail: `${c.req.header('Accept-Language')?.startsWith('en') ? 'New' : '新增'} API Key: ${record.name} (${record.keyPrefix})`,
      timestamp: new Date().toISOString(),
    },
  });

  return jsonOk(
    c,
    {
      ...sanitizeKey(record),
      rawKey: generated.rawKey,
    },
    undefined,
    201,
  );
});

keysRouter.patch('/keys/:id', requireAuth, async (c) => {
  const user = c.get('user');
  const keyId = c.req.param('id');
  const record = store.apiKeys.find((k) => k.id === keyId);
  if (!record) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'API Key 不存在');
  }
  if (record.userId !== user.id && user.role === 'user') {
    return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '无权修改他人密钥');
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid update');
  }

  Object.assign(record, parsed.data);
  recordAudit(c, user, 'api_key.update', 'api_key', record.id, parsed.data);
  return jsonOk(c, sanitizeKey(record));
});

keysRouter.delete('/keys/:id', requireAuth, (c) => {
  const user = c.get('user');
  const keyId = c.req.param('id');
  if (!keyId) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, 'Missing key id');
  const idx = store.apiKeys.findIndex((k) => k.id === keyId);
  if (idx === -1) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'API Key 不存在');
  }
  const target = store.apiKeys[idx];
  if (target.userId !== user.id && user.role === 'user') {
    return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '无权撤销他人密钥');
  }
  store.apiKeys.splice(idx, 1);
  recordAudit(c, user, 'api_key.revoke', 'api_key', keyId, { keyPrefix: target.keyPrefix });
  return jsonOk(c, { deleted: true, id: keyId });
});
