import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  adjustCreditSchema,
  createRedemptionCodesSchema,
  HFI_ERROR_CODES,
  redeemCodeSchema,
} from '@hfi/shared';
import { store, toPublicUser } from '../db/store.js';
import { generateRedemptionCode, sha256Hex } from '../security/hash.js';
import {
  jsonErr,
  jsonOk,
  recordAudit,
  requireAuth,
  requireRole,
  type AuthContextVariables,
} from './middleware.js';

export const billingRouter = new Hono<{ Variables: AuthContextVariables }>();

billingRouter.get('/billing/transactions', requireAuth, (c) => {
  const user = c.get('user');
  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const scope = c.req.query('scope');
  const list =
    isAdmin && scope === 'all'
      ? store.transactions
      : store.transactions.filter((t) => t.userId === user.id);
  const type = c.req.query('type');
  const filtered = type && type !== 'all' ? list.filter(tx => tx.type === type) : list;
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(c.req.query('pageSize')) || 100)));
  const page = Math.max(1, Math.floor(Number(c.req.query('page')) || 1));
  return jsonOk(c, filtered.slice((page - 1) * pageSize, page * pageSize), {page, pageSize, total: filtered.length});
});

billingRouter.post('/billing/redeem', requireAuth, async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = redeemCodeSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid code');
  }

  const codeHash = sha256Hex(parsed.data.code.trim().toUpperCase());
  const codeRecord = store.redemptionCodes.find((r) => r.codeHash === codeHash);
  if (!codeRecord) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '兑换码不存在');
  }
  if (codeRecord.usedCount >= codeRecord.maxUses) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '兑换码已达到使用上限');
  }
  if (codeRecord.expiresAt && Date.parse(codeRecord.expiresAt) < Date.now()) {
    return jsonErr(c, 410, HFI_ERROR_CODES.VALIDATION_ERROR, '兑换码已过期');
  }

  codeRecord.usedCount += 1;
  user.creditBalance = Number((user.creditBalance + codeRecord.creditAmount).toFixed(6));

  const tx = {
    id: crypto.randomUUID(),
    userId: user.id,
    type: 'redeem' as const,
    amount: codeRecord.creditAmount,
    balanceAfter: user.creditBalance,
    refTraceId: null,
    note: `核销兑换码 ${codeRecord.codePrefix}`,
    operatorId: null,
    createdAt: new Date().toISOString(),
  };
  store.transactions.unshift(tx);
  recordAudit(c, user, 'billing.redeem', 'redemption_code', codeRecord.id, {
    creditAmount: codeRecord.creditAmount,
  });

  return jsonOk(c, {
    credited: codeRecord.creditAmount,
    creditBalance: user.creditBalance,
    transaction: tx,
  });
});

billingRouter.get('/admin/users', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  const q = c.req.query('q')?.trim().toLowerCase();
  let list = store.users.map(toPublicUser);
  if (q) {
    list = list.filter(
      (u) => u.email.toLowerCase().includes(q) || u.username.toLowerCase().includes(q),
    );
  }
  return jsonOk(c, list);
});

billingRouter.patch('/admin/users/:id', requireAuth, requireRole('super_admin', 'admin'), async (c) => {
  const actor = c.get('user');
  const id = c.req.param('id');
  const target = store.users.find((u) => u.id === id);
  if (!target) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '用户不存在');

  const body = (await c.req.json().catch(() => null)) as {
    status?: 'active' | 'suspended';
    role?: 'super_admin' | 'admin' | 'user';
  } | null;
  if (!body) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, 'Invalid payload');

  if (body.role && body.role !== target.role) {
    if (actor.role !== 'super_admin') {
      return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '仅超级管理员可变更角色');
    }
    target.role = body.role;
  }
  if (body.status) {
    target.status = body.status;
  }

  recordAudit(c, actor, 'user.update', 'user', target.id, body);
  return jsonOk(c, toPublicUser(target));
});

billingRouter.post('/admin/users/:id/credit', requireAuth, requireRole('super_admin', 'admin'), async (c) => {
  const actor = c.get('user');
  const id = c.req.param('id');
  const target = store.users.find((u) => u.id === id);
  if (!target) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '用户不存在');

  const body = await c.req.json().catch(() => null);
  const parsed = adjustCreditSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid amount');
  }

  target.creditBalance = Number(Math.max(0, target.creditBalance + parsed.data.amount).toFixed(6));
  const tx = {
    id: crypto.randomUUID(),
    userId: target.id,
    type: 'admin_adjust' as const,
    amount: parsed.data.amount,
    balanceAfter: target.creditBalance,
    refTraceId: null,
    note: parsed.data.note,
    operatorId: actor.id,
    createdAt: new Date().toISOString(),
  };
  store.transactions.unshift(tx);
  recordAudit(c, actor, 'user.adjust_credit', 'user', target.id, parsed.data);

  return jsonOk(c, { user: toPublicUser(target), transaction: tx });
});

billingRouter.get('/admin/redemption-codes', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  return jsonOk(c, store.redemptionCodes);
});

billingRouter.post('/admin/redemption-codes', requireAuth, requireRole('super_admin', 'admin'), async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = createRedemptionCodesSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const expiresAt = parsed.data.expiresInDays
    ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString()
    : null;

  const created: Array<{ id: string; rawCode: string; codePrefix: string; creditAmount: number; maxUses: number }> = [];
  for (let i = 0; i < parsed.data.count; i += 1) {
    const gen = generateRedemptionCode();
    const record = {
      id: crypto.randomUUID(),
      codeHash: gen.codeHash,
      codePrefix: gen.codePrefix,
      rawCodeHint: gen.rawCode,
      creditAmount: parsed.data.creditAmount,
      maxUses: parsed.data.maxUses,
      usedCount: 0,
      expiresAt,
      createdBy: actor.id,
      createdAt: new Date().toISOString(),
    };
    store.redemptionCodes.unshift(record);
    created.push({
      id: record.id,
      rawCode: gen.rawCode,
      codePrefix: record.codePrefix,
      creditAmount: record.creditAmount,
      maxUses: record.maxUses,
    });
  }

  recordAudit(c, actor, 'redemption.batch_create', 'redemption_code', String(created.length), {
    count: parsed.data.count,
    creditAmount: parsed.data.creditAmount,
  });

  return jsonOk(c, created, undefined, 201);
});
