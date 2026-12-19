import { z } from 'zod';
import { canApi, accessEntry, accessError, accessSchema, canChat, currentAccess } from '../modelAccess.js';
import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  createRoutingRuleSchema,
  HFI_ERROR_CODES,
  upsertModelSchema,
} from '@hfi/shared';
import { store } from '../db/store.js';
import {
  jsonErr,
  jsonOk,
  recordAudit,
  requireAuth,
  requireRole,
  type AuthContextVariables,
} from './middleware.js';

export const modelsRouter = new Hono<{ Variables: AuthContextVariables }>();

modelsRouter.get('/models/catalog', requireAuth, (c) => {
  if (c.req.query('scope') === 'api') {
    return jsonOk(c, store.models.filter(m => canApi(m)).map(m => {
      const entry = accessEntry(m);
      return { publicModelId: m.publicModelId, displayName: entry.apiId };
    }));
  }
  const providers = new Set(store.providers.filter(provider => provider.status === 'active'
    && !provider.baseUrl.startsWith('mock:') && store.accounts.some(account =>
      account.providerId === provider.id && !['disabled', 'exhausted'].includes(account.healthStatus)
      && !(account.cooldownUntil && Date.parse(account.cooldownUntil) > Date.now()))).map(provider => provider.id));
  const routed = new Set(store.routingRules.filter(rule => rule.enabled && rule.scope !== 'api' && providers.has(rule.providerId))
    .map(rule => rule.publicModelId));
  const config = store.modelAccess;
  return jsonOk(c, store.models.filter(m => canChat(m) && routed.has(m.publicModelId)).map(m => {
    const entry = accessEntry(m);
    return { ...m, displayName: entry.chatName, advanced: entry.advanced, chatDefault: config && config.defaultId === m.id,
      tiers: config && Object.entries(config.tiers).filter(([, id]) => id === m.id).map(([tier]) => tier) };
  }));
});

modelsRouter.get('/admin/model-access', requireAuth, requireRole('super_admin', 'admin'), c => jsonOk(c, currentAccess()));

modelsRouter.post('/admin/model-access', requireAuth, requireRole('super_admin', 'admin'), async c => {
  const parsed = accessSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请检查模型名称和 API 调用 ID');
  const error = accessError(parsed.data);
  if (error) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, error);
  store.modelAccess = parsed.data;
  recordAudit(c, c.get('user'), 'model.access', 'models', 'catalog', parsed.data);
  return jsonOk(c, currentAccess());
});

modelsRouter.get('/admin/models', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  return jsonOk(c, store.models);
});

modelsRouter.patch('/admin/models/:id', requireAuth, requireRole('super_admin', 'admin'), async c => {
  const model = store.models.find(m => m.id === c.req.param('id'));
  if (!model) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '模型不存在');
  const patch = upsertModelSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!patch.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请检查模型配置');
  const before = model.publicModelId;
  const after = patch.data.publicModelId ?? before;
  const config = currentAccess();
  if (config.defaultId === model.id && (patch.data.enabled === false || (patch.data.capabilities && !patch.data.capabilities.includes('chat'))))
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '请先更换默认聊天模型');
  if (after !== before) {
    const taken = (id: string) => id.toLowerCase() === after.toLowerCase() && id !== before;
    if (store.models.some(m => taken(m.publicModelId)) || store.routingRules.some(r => taken(r.publicModelId))
      || store.apiKeys.some(k => k.allowedModels.some(taken)))
      return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '该内部路由 ID 已被占用');
    // Pin implicit aliases and tier selections before changing the legacy route key.
    if (!store.modelAccess && config.defaultId) store.modelAccess = config;
    for (const rule of store.routingRules) if (rule.publicModelId === before) rule.publicModelId = after;
    for (const key of store.apiKeys) key.allowedModels = key.allowedModels.map(id => id === before ? after : id);
  }
  Object.assign(model, patch.data);
  recordAudit(c, c.get('user'), 'model.update', 'model_pricing', model.id, { previousId: before, ...patch.data });
  return jsonOk(c, model);
});

modelsRouter.post('/admin/models', requireAuth, requireRole('super_admin', 'admin'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = upsertModelSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid model');
  }

  const existing = store.models.find((m) => m.publicModelId === parsed.data.publicModelId);
  if (existing) {
    if (store.modelAccess?.defaultId === existing.id && (!parsed.data.enabled || !parsed.data.capabilities.includes('chat')))
      return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '请先更换默认聊天模型');
    Object.assign(existing, parsed.data);
    recordAudit(c, user, 'model.update', 'model_pricing', existing.id, parsed.data);
    return jsonOk(c, existing);
  }

  const record = {
    id: crypto.randomUUID(),
    ...parsed.data,
  };
  store.models.push(record);
  recordAudit(c, user, 'model.create', 'model_pricing', record.id, parsed.data);
  return jsonOk(c, record, undefined, 201);
});

modelsRouter.delete('/admin/models/:id', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  const id = c.req.param('id');
  const idx = store.models.findIndex((m) => m.id === id);
  if (idx === -1) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '模型不存在');
  if (store.modelAccess?.defaultId === id) return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '请先更换默认聊天模型');
  store.models.splice(idx, 1);
  return jsonOk(c, { deleted: true });
});

modelsRouter.get('/admin/routing-rules', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  const rows = store.routingRules.map((rule) => {
    const provider = store.providers.find((p) => p.id === rule.providerId);
    return {
      ...rule,
      providerName: provider?.name ?? 'Unknown',
      providerKind: provider?.kind ?? 'custom_http',
    };
  });
  return jsonOk(c, rows);
});

const ruleSchema = createRoutingRuleSchema.extend({
  scope: z.enum(['chat','api','both']).default('both'),
});

modelsRouter.on(['POST','PATCH'], ['/admin/routing-rules','/admin/routing-rules/:id'], requireAuth, requireRole('super_admin', 'admin'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = ruleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid rule');
  }
  const provider = store.providers.find((p) => p.id === parsed.data.providerId);
  if (!provider) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, 'Provider 不存在');

  if (!store.models.some(m => m.publicModelId === parsed.data.publicModelId))
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '内部路由不存在');
  const id = c.req.param('id');
  if (c.req.method === 'PATCH' || id) {
    const current = store.routingRules.find(r => r.id === id);
    if (!current || c.req.method !== 'PATCH') return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '规则不存在');
    const updated = { ...current, ...parsed.data };
    store.routingRules[store.routingRules.indexOf(current)] = updated;
    recordAudit(c,user,'routing_rule.update','routing_rule',updated.id,parsed.data);
    return jsonOk(c,updated);
  }

  const rule = {
    id: crypto.randomUUID(),
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  store.routingRules.push(rule);
  recordAudit(c, user, 'routing_rule.create', 'routing_rule', rule.id, parsed.data);
  return jsonOk(c, rule, undefined, 201);
});

modelsRouter.delete('/admin/routing-rules/:id', requireAuth, requireRole('super_admin', 'admin'), (c) => {
  const id = c.req.param('id');
  const idx = store.routingRules.findIndex((r) => r.id === id);
  if (idx === -1) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '规则不存在');
  store.routingRules.splice(idx, 1);
  return jsonOk(c, { deleted: true });
});
