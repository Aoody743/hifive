import { ModelAccess } from './ModelAccess';
import { DialogAction } from '@/components/ui/DialogAction';
import { t, useLanguage } from '@/lib/locale';
import { navigate } from '@/lib/router';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { Delete02Icon, PencilIcon, PlusIcon } from '@hugeicons/core-free-icons';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassButton } from '@/components/liquid-glass';
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { PlatformInput } from '@/components/ui/PlatformInput';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { toast } from '@/components/liquid-glass/glass-toast';
import { DialogFields, PageHeader, Panel, StatusPill } from '@/components/ui/Panel';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import './admin-lists.css';

interface VirtualModel {
  id: string;
  publicModelId: string;
  displayName: string;
  inputPricePer1m: number;
  outputPricePer1m: number;
  cacheReadPricePer1m: number;
  cacheWritePricePer1m: number;
  contextWindow: number;
  capabilities: string[];
  enabled: boolean;
  description: string;
}

interface RoutingRule {
  scope?: 'chat' | 'api' | 'both';
  id: string;
  publicModelId: string;
  providerId: string;
  providerName: string;
  providerKind: string;
  upstreamModelId: string;
  strategy: string;
  priority: number;
  weight: number;
  isFallback: boolean;
  enabled: boolean;
}

interface ProviderOption {
  id: string;
  name: string;
}

const CAPABILITY_OPTIONS = ['chat', 'tools', 'reasoning', 'streaming', 'anthropic_messages', 'responses_api'];

const getStrategies = () => [
  { value: 'least_inflight', label: t("最少并发优先") },
  { value: 'priority', label: t("按优先级切换") },
  { value: 'weighted_rr', label: t("加权轮询") },
];

export function RoutingPage({ tab }: { tab: 'access' | 'models' | 'rules' }) {
  const en = useLanguage() === 'en';
  const strategies = getStrategies();
  const qc = useQueryClient();
  const [theme] = useTheme();

  const [modelOpen, setModelOpen] = useState(false);
  const [removing, setRemoving] = useState<RoutingRule | null>(null);
  const [editing, setEditing] = useState<VirtualModel | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [mPublicId, setMPublicId] = useState('');
  const [mDisplayName, setMDisplayName] = useState('');
  const [mInputPrice, setMInputPrice] = useState('3.0');
  const [mOutputPrice, setMOutputPrice] = useState('15.0');
  const [mCachePrice, setMCachePrice] = useState('0.3');
  const [mContext, setMContext] = useState('200000');
  const [mCaps, setMCaps] = useState<string[]>(['chat', 'tools', 'streaming']);

  const [ruleId, setRuleId] = useState('');
  const [scope, setScope] = useState('both');
  const [priority, setPriority] = useState('10');
  const [weight, setWeight] = useState('100');
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [publicModelId, setPublicModelId] = useState('hifive-smart');
  const [providerId, setProviderId] = useState('');
  const [upstreamModelId, setUpstreamModelId] = useState('smart');
  const [strategy, setStrategy] = useState('least_inflight');
  const [isFallback, setIsFallback] = useState(false);

  const modelsQuery = useQuery({
    queryKey: ['admin-models'],
    queryFn: () => apiRequest<VirtualModel[]>('/api/v1/admin/models'),
  });

  const rulesQuery = useQuery({
    enabled: tab !== 'models',
    queryKey: ['admin-rules'],
    queryFn: () => apiRequest<RoutingRule[]>('/api/v1/admin/routing-rules'),
  });

  const providersQuery = useQuery({
    enabled: tab === 'rules',
    queryKey: ['admin-providers'],
    queryFn: () => apiRequest<ProviderOption[]>('/api/v1/admin/providers'),
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/admin/routing-rules/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ title: t("路由规则已删除") });
      void qc.invalidateQueries({ queryKey: ['admin-rules'] });
    },
  });

  const models = modelsQuery.data?.data ?? [];
  const rules = rulesQuery.data?.data ?? [];
  const providers = providersQuery.data?.data ?? [];
  const queries = tab === 'models' ? [modelsQuery] : tab === 'access' ? [modelsQuery, rulesQuery] : [modelsQuery, providersQuery, rulesQuery];
  const loading = queries.some(query => query.isPending);
  const failed = queries.filter(query => query.isError);
  const missingSetup = !providers.length || !models.length;
  const duplicateModel = models.some(m => m.id !== editing?.id && m.publicModelId.toLowerCase() === mPublicId.trim().toLowerCase());
  const invalidPrice = [mInputPrice, mOutputPrice, mCachePrice].some(value => !value.trim() || Number(value) < 0);

  const openNewModel = () => {
    setEditing(null);
    setEnabled(true);
    setMPublicId('');
    setMDisplayName('');
    setMInputPrice('2.0');
    setMOutputPrice('8.0');
    setMCachePrice('0.2');
    setMContext('200000');
    setMCaps(['chat', 'tools', 'streaming']);
    setModelOpen(true);
  };

  const openEditModel = (m: VirtualModel) => {
    setEditing(m);
    setEnabled(m.enabled);
    setMPublicId(m.publicModelId);
    setMDisplayName(m.displayName);
    setMInputPrice(String(m.inputPricePer1m));
    setMOutputPrice(String(m.outputPricePer1m));
    setMCachePrice(String(m.cacheReadPricePer1m));
    setMContext(String(m.contextWindow));
    setMCaps(m.capabilities);
    setModelOpen(true);
  };

  const handleSaveModel = async () => {
    await apiRequest('/api/v1/admin/models' + (editing ? '/' + editing.id : ''), {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify({
        publicModelId: mPublicId.trim(),
        displayName: mDisplayName.trim() || mPublicId.trim(),
        inputPricePer1m: Number(mInputPrice) || 0,
        outputPricePer1m: Number(mOutputPrice) || 0,
        cacheReadPricePer1m: Number(mCachePrice) || 0,
        contextWindow: Number(mContext) || 200000,
        capabilities: mCaps,
        cacheWritePricePer1m: editing?.cacheWritePricePer1m,
        description: editing?.description,
        enabled,
      }),
    });
    setModelOpen(false);
    toast({ title: t("虚拟模型已保存") });
    void qc.invalidateQueries({ queryKey: ['admin-rules'] });
    void qc.invalidateQueries({ queryKey: ['api-keys'] });
    void qc.invalidateQueries({ queryKey: ['admin-models'] });
    void qc.invalidateQueries({ queryKey: ['model-access'] });
    void qc.invalidateQueries({ queryKey: ['models-catalog'] });
  };

  const invalidRule = !upstreamModelId.trim() || !Number.isInteger(+weight) || +weight<1 || +weight>1000 ||
    !Number.isInteger(+priority) || +priority<1 || +priority>999;
  const handleCreateRule = async () => {
    await apiRequest('/api/v1/admin/routing-rules' + (ruleId ? '/' + ruleId : ''), {
      method: ruleId ? 'PATCH' : 'POST',
      body: JSON.stringify({
        publicModelId,
        providerId: providerId || providers[0]?.id,
        upstreamModelId: upstreamModelId.trim(),
        strategy,
        priority: Number(priority),
        weight: Number(weight),
        scope, enabled: ruleEnabled,
        isFallback,
      }),
    });
    setRuleOpen(false);
    toast({ title: en ? 'Route saved' : '路由规则已保存' });
    void qc.invalidateQueries({ queryKey: ['models-catalog'] });
    void qc.invalidateQueries({ queryKey: ['admin-rules'] });
  };

  return (
    <div className="ops-list ops-routing">
      <PageHeader
        title={t("模型与路由")}
        actions={
          <>
            <PlatformTabs
              aria-label={t("模型管理")}
              value={tab}
              onValueChange={(value) => navigate(value === 'rules' ? '/routing/rules' : value === 'models' ? '/routing/pricing' : '/routing')}
              options={[
                { value: 'access', label: en ? 'Availability' : '模型分配' },
                { value: 'models', label: t("模型定价") },
                { value: 'rules', label: t("路由规则") },
              ]}
            />
            {tab === 'access' ? null : tab === 'models' ? (
              <GlassButton
                size="md"
                material="tinted"
                className="bg-primary text-white"
                disabled={loading || !!failed.length}
                onClick={openNewModel}
              >
                <HugeiconsIcon icon={PlusIcon} size={16} />
                {t("新增模型")}
              </GlassButton>
            ) : (
              <GlassButton
                size="md"
                material="tinted"
                className="bg-primary text-white"
                disabled={loading || !!failed.length || missingSetup}
                onClick={() => {
                  setPublicModelId(models[0]?.publicModelId ?? '');
                  setUpstreamModelId('');
                  setRuleId('');
                  setScope('both');
                  setPriority('10');
                  setWeight('100');
                  setRuleEnabled(true);
                  setStrategy('weighted_rr');
                  setProviderId(providers[0]?.id ?? '');
                  setIsFallback(false);
                  setRuleOpen(true);
                }}
              >
                <HugeiconsIcon icon={PlusIcon} size={16} />
                {t("新增规则")}
              </GlassButton>
            )}
          </>
        }
      />

      {failed.length ? <div className="ops-state" role="alert">
        {en ? 'Could not load configuration.' : '配置加载失败。'}
        <button onClick={() => failed.forEach(query => void query.refetch())}>{t('重试')}</button>
      </div> : loading ? <div className="ops-state" role="status">{t('正在加载…')}</div> : null}
      {tab === 'rules' && !loading && !failed.length && missingSetup && <div className="ops-state" role="status">
        {en ? 'Set up routing first.' : '创建规则前，请先配置'}
        {!providers.length && <button onClick={() => navigate('/providers')}>{t('服务商')}</button>}
        {!models.length && <button onClick={() => navigate('/routing')}>{t('模型')}</button>}
      </div>}
      {tab === 'access' ? (!loading && !failed.length && <ModelAccess models={models} rules={rules} />) : tab === 'models' ? (
        <Panel skipGlass>
          <div className="table-region">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">{en ? 'Route ID' : '内部路由 ID'}</th>
                  <th className="px-4 py-2.5 font-medium">{t("名称与能力")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("输入 ($/1M)")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("输出 ($/1M)")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("缓存读取 ($/1M)")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("上下文")}</th>
                  <th className="px-5 py-2.5 text-right font-medium">{t("操作")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {models.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--muted)]/50">
                    <td data-label={en ? 'Route ID' : '内部路由 ID'} className="px-5 py-3 font-mono text-xs font-semibold">
                      {m.publicModelId}
                      {!m.enabled && <div className="mt-1 text-[var(--status-warn)] font-sans font-normal">{t('已停用')}</div>}
                    </td>
                    <td data-label={t("名称与能力")} className="px-4 py-3">
                      <div className="font-medium">{m.displayName}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {m.capabilities.map((c) => (
                          <span
                            key={c}
                            className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted-foreground)]"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td
                      data-label={t("输入 ($/1M)")}
                      className="px-4 py-3 text-right font-mono text-xs tabular-nums"
                    >
                      ${m.inputPricePer1m.toFixed(2)}
                    </td>
                    <td
                      data-label={t("输出 ($/1M)")}
                      className="px-4 py-3 text-right font-mono text-xs tabular-nums"
                    >
                      ${m.outputPricePer1m.toFixed(2)}
                    </td>
                    <td
                      data-label={t("缓存读取 ($/1M)")}
                      className="px-4 py-3 text-right font-mono text-xs tabular-nums"
                    >
                      ${m.cacheReadPricePer1m.toFixed(2)}
                    </td>
                    <td data-label={t("上下文")} className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {(m.contextWindow / 1000).toFixed(0)}K
                    </td>
                    <td data-label={t("操作")} className="px-5 py-3 text-right">
                      <GlassButton
                        size="sm"
                        material="tinted"
                        className="bg-stage text-foreground"
                        onClick={() => openEditModel(m)}
                        title={t('编辑模型 {0}', m.publicModelId)}
                        aria-label={t("编辑模型 {0}", m.publicModelId)}
                      >
                        <HugeiconsIcon icon={PencilIcon} size={14} />
                      </GlassButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!models.length && !loading && !failed.length && (
            <p className="ops-state" role="status">{t("暂无模型")}</p>
          )}
        </Panel>
      ) : (
        <Panel skipGlass>
          <div className="table-region">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">{t("模型与服务商")}</th>
                  <th className="px-4 py-2.5 font-medium">{en?'Scope · Strategy':'适用范围 · 策略'}</th>
                  <th className="px-4 py-2.5 font-medium">{en?'Weight':'权重'}</th>
                  <th className="px-4 py-2.5 font-medium">{t("层级")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("优先级")}</th>
                  <th className="px-5 py-2.5 text-right font-medium">{t("操作")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rules.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--muted)]/50">
                    <td data-label={t("模型与服务商")} className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                        <span className="font-semibold text-[var(--foreground)]">{r.publicModelId}</span>
                        <span className="text-[var(--muted-foreground)]">→</span>
                        <span>{r.providerName}</span>
                        <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[var(--brand)]">
                          {r.upstreamModelId}
                        </span>
                      </div>
                    </td>
                    <td data-label={t("调度策略")} className="px-4 py-3 text-xs text-muted-foreground">
                      <div>{r.scope==='api'?'API':r.scope==='chat'?(en?'Chat':'聊天'):(en?'Chat + API':'聊天和 API')}</div>
                      {strategies.find((item) => item.value === r.strategy)?.label ?? r.strategy}
                    </td>
                    <td data-label={en?'Weight':'权重'} className="px-4 py-3">{r.weight}</td>
                    <td data-label={t("层级")} className="px-4 py-3">
                      <StatusPill
                        label={!r.enabled ? (en?'Off':'停用') : r.isFallback ? t("备用") : t("主用")}
                        tone={r.isFallback ? 'warn' : 'ok'}
                      />
                    </td>
                    <td data-label={t("优先级")} className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {r.priority}
                    </td>
                    <td data-label={t("操作")} className="px-5 py-3 text-right">
                      <GlassButton size="sm" material="tinted" className="bg-stage"
                        aria-label={en?'Edit rule':'编辑规则'} onClick={()=>{
                          setRuleId(r.id); setScope(r.scope ?? 'both'); setRuleEnabled(r.enabled);
                          setPublicModelId(r.publicModelId); setProviderId(r.providerId);
                          setUpstreamModelId(r.upstreamModelId); setStrategy(r.strategy);
                          setWeight(String(r.weight)); setPriority(String(r.priority));
                          setIsFallback(r.isFallback); setRuleOpen(true);
                        }}><HugeiconsIcon icon={PencilIcon} size={14} /></GlassButton>
                      <GlassButton
                        size="sm"
                        material="tinted"
                        className="bg-stage text-[var(--status-err)]" 
                        onClick={() => setRemoving(r)}
                        title={t('删除路由 {0}', r.id)}
                        aria-label={t("删除路由 {0}", r.id)}
                      >
                        <HugeiconsIcon icon={Delete02Icon} size={14} />
                      </GlassButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rules.length && !loading && !failed.length && !missingSetup && (
            <p className="ops-state" role="status">{t("暂无路由规则")}</p>
          )}
        </Panel>
      )}

      <GlassDialog alert open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{t("删除这条路由？")}</GlassDialogTitle>
          <GlassDialogDescription className="wrap-anywhere">
            {removing?.publicModelId} {t("将不再通过这条规则连接到")} {removing?.providerName}。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <DialogAction>{t("取消")}</DialogAction>
            <DialogAction
              variant="solid"
              action={async () => {
                if (removing) await deleteRuleMutation.mutateAsync(removing.id);
              }}
            >
              {t("删除")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Upsert Virtual Model Dialog */}
      <GlassDialog open={modelOpen} onOpenChange={setModelOpen}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{editing ? t("编辑模型") : t("新增模型")}</GlassDialogTitle>
          <GlassDialogDescription>{t("价格单位为美元，每百万 Token 计费。")}</GlassDialogDescription>

          <DialogFields>
            <div className="grid gap-1.5">
            <span className="text-sm font-medium">{en ? 'Route ID' : '内部路由 ID'}</span>
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={en ? 'Route ID (e.g. hifive-smart)' : '内部路由 ID（如 hifive-smart）'}
              maxLength={128}
              aria-label={en ? 'Route ID' : '内部路由 ID'}
              value={mPublicId}
              onValueChange={setMPublicId}
            />
            </div>
            {editing && <p className="text-xs text-muted-foreground">{en ? 'Route ID changes update rules and key permissions. The API ID stays the same.' : '修改内部路由 ID 会同步更新规则和密钥权限，对外 API ID 保持不变。'}</p>}
            {duplicateModel && <p role="alert" className="text-sm text-[var(--status-err)]">{en ? 'This model ID already exists.' : '该模型 ID 已存在。'}</p>}
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={en ? 'Internal name' : '内部名称'}
              aria-label={en ? 'Internal name' : '内部名称'}
              maxLength={128}
              value={mDisplayName}
              onValueChange={setMDisplayName}
            />
            <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2">
              <div>
                {t("输入价格")}
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  placeholder={t("输入 $/1M")}
                  value={mInputPrice}
                  onValueChange={setMInputPrice}
                />
              </div>
              <div>
                {t("输出价格")}
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  placeholder={t("输出 $/1M")}
                  value={mOutputPrice}
                  onValueChange={setMOutputPrice}
                />
              </div>
              <div>
                {t("缓存读取价格")}
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  placeholder={t("缓存读 $/1M")}
                  value={mCachePrice}
                  onValueChange={setMCachePrice}
                />
              </div>
              <div>
                {t("上下文窗口")}
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  placeholder={t("上下文窗口")}
                  value={mContext}
                  onValueChange={setMContext}
                />
              </div>
            </div>
            <Switch size="sm" theme={theme} color="#1765ce" label={en ? 'Enable model' : '启用模型'} checked={enabled} onChange={setEnabled} />
            <div className="pt-1">
              <div className="mb-2 text-xs font-medium text-[var(--muted-foreground)]">{t("协议与能力标签")}</div>
              <div className="grid grid-cols-2 gap-2">
                {CAPABILITY_OPTIONS.map((cap) => (
                  <Checkbox
                    key={cap}
                    size="sm"
                    theme={theme}
                    color="#3291FF"
                    label={
                      (
                        {
                          chat: t("对话"),
                          tools: t("工具调用"),
                          reasoning: t("推理"),
                          streaming: t("流式回复"),
                          anthropic_messages: 'Messages',
                          responses_api: 'Responses',
                        } as Record<string, string>
                      )[cap] ?? cap
                    }
                    checked={mCaps.includes(cap)}
                    onChange={(checked) =>
                      setMCaps((prev) =>
                        checked ? Array.from(new Set([...prev, cap])) : prev.filter((c) => c !== cap),
                      )
                    }
                  />
                ))}
              </div>
            </div>
          </DialogFields>

          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
            <DialogAction variant="solid" action={handleSaveModel} disabled={!mPublicId.trim() || duplicateModel || invalidPrice || !Number.isInteger(Number(mContext)) || Number(mContext) <= 0}>
              {t("保存模型")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Add Routing Rule Dialog */}
      <GlassDialog open={ruleOpen} onOpenChange={setRuleOpen}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{ruleId ? (en?'Edit rule':'编辑路由规则') : t("新增路由规则")}</GlassDialogTitle>
          <GlassDialogDescription>{en?'Lower priority numbers run first. At equal priority, weights 2 and 1 split requests 2 to 1. Backups run last.':'优先级数字越小越先用。同级加权轮询时，权重 2 和 1 按 2∶1 分配请求。主用都失败后再用备用。'}</GlassDialogDescription>

          <DialogFields>
            <GlassSelect
              label={en ? 'Route' : '内部路由'}
              className="w-full"
              value={publicModelId}
              onValueChange={(v) => v && setPublicModelId(v)}
              options={models.map((m) => ({ value: m.publicModelId, label: m.publicModelId }))}
            />
            <GlassSelect
              label={t("目标提供商")}
              className="w-full"
              value={providerId}
              onValueChange={(v) => v && setProviderId(v)}
              options={providers.map((p) => ({ value: p.id, label: p.name }))}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("上游真实模型名（如 smart / claude-sonnet-4-6）")}
              value={upstreamModelId}
              onValueChange={setUpstreamModelId}
            />
            <GlassSelect label={en?'Scope':'适用范围'} className="w-full" value={scope} onValueChange={v=>v && setScope(v)}
              options={[{value:'both',label:en?'Chat + API':'聊天和 API'},{value:'chat',label:en?'Chat only':'仅聊天'},{value:'api',label:en?'API only':'仅 API'}]} />
            <GlassSelect
              label={t("调度算法")}
              className="w-full"
              value={strategy}
              onValueChange={(v) => v && setStrategy(v)}
              options={strategies}
            />
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label>{en?'Priority':'优先级'}<input className="block w-full rounded-lg border border-border p-2" type="number" min="1" max="999" value={priority} onChange={e=>setPriority(e.target.value)} /></label>
              <label>{en?'Weight':'权重'}<input className="block w-full rounded-lg border border-border p-2" type="number" min="1" max="1000" value={weight} onChange={e=>setWeight(e.target.value)} /></label>
            </div>
            <Switch size="sm" theme={theme} label={en?'Enabled':'启用规则'} checked={ruleEnabled} onChange={setRuleEnabled}/>
            <div className="pt-1">
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("设为备用路由")}
                checked={isFallback}
                onChange={setIsFallback}
              />
            </div>
          </DialogFields>

          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
            <DialogAction variant="solid" action={handleCreateRule} disabled={invalidRule}>
              {ruleId ? t("保存") : t("创建规则")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
