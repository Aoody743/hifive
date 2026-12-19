import { z } from 'zod';
import { store, type VirtualModelRecord } from './db/store.js';

const name = z.string().trim().min(1).max(128);
export const accessSchema = z.object({
  defaultId: name,
  tiers: z.object({ fast: z.string(), balanced: z.string(), deep: z.string() }),
  entries: z.array(z.object({
    id: name,
    advanced: z.boolean(),
    chatName: name,
    api: z.boolean(),
    apiId: name.regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/),
    apiLabel: z.string().trim().max(128),
  })),
});
export type ModelAccess = z.infer<typeof accessSchema>;

export function accessEntry(m: VirtualModelRecord) {
  const entry = store.modelAccess?.entries.find(e => e.id === m.id);
  // Existing installations keep their catalog until first save. New routes then require explicit publication.
  return entry ?? {
    id: m.id, advanced: !store.modelAccess && m.capabilities.includes('chat'), chatName: m.displayName,
    api: !store.modelAccess, apiId: m.publicModelId, apiLabel: '',
  };
}

export function currentAccess(): ModelAccess {
  const entries = store.models.map(accessEntry);
  const chat = store.models.filter(m => m.enabled && m.capabilities.includes('chat') && hasRoute(m, 'chat'));
  if (store.modelAccess) {
    const tiers = {...store.modelAccess.tiers};
    for (const tier of Object.keys(tiers) as (keyof typeof tiers)[]) {
      if (!chat.some(m => m.id === tiers[tier])) tiers[tier] = '';
    }
    return { ...store.modelAccess, tiers, entries };
  }
  const find = (id: string) => chat.find(m => m.publicModelId === id);
  const standard = find('hfi-balanced') ?? find('hfi-smart') ?? find('hfi-fast') ?? chat[0];
  const deep = [find('hfi-advanced'), find('hfi-smart')].find(m => m && m !== standard && m.capabilities.includes('reasoning'));
  return {
    defaultId: standard?.id ?? '', entries,
    tiers: { fast: find('hfi-fast')?.id ?? '', balanced: standard?.id ?? '', deep: deep?.id ?? '' },
  };
}

function hasRoute(m: VirtualModelRecord, scope: 'api' | 'chat') {
  return store.routingRules.some(r => r.enabled && r.publicModelId === m.publicModelId &&
    (!r.scope || r.scope === 'both' || r.scope === scope));
}

export function canApi(m: VirtualModelRecord) {
  return m.enabled && accessEntry(m).api && hasRoute(m, 'api');
}

export function canChat(m: VirtualModelRecord) {
  return m.enabled && m.capabilities.includes('chat') &&
    (store.modelAccess?.defaultId === m.id || accessEntry(m).advanced);
}

export function accessError(config: ModelAccess) {
  const ids = new Set(config.entries.map(e => e.id));
  if (ids.size !== config.entries.length || ids.size !== store.models.length || store.models.some(m => !ids.has(m.id)))
    return '模型列表已变化，请刷新页面';
  const valid = (id: string) => store.models.some(m => m.id === id && m.enabled && m.capabilities.includes('chat') && hasRoute(m, 'chat'));
  if (!valid(config.defaultId)) return '请选择已配置聊天路由的简洁模式模型';
  for (const id of Object.values(config.tiers)) {
    if (id && (!valid(id) || !config.entries.some(e => e.id === id && e.advanced))) return '聊天档位只能使用已启用的高级模式模型';
  }
  const unique = (names: string[]) => new Set(names.map(s => s.toLowerCase())).size === names.length;
  if (!unique(config.entries.filter(e => e.api).map(e => e.apiId))) return 'API 调用名称不能重复';
  if (!unique(config.entries.filter(e => e.advanced).map(e => e.chatName))) return '高级模式名称不能重复';
}
