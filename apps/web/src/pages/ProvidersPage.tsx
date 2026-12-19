import { DialogAction } from '@/components/ui/DialogAction';
import { t } from '@/lib/locale';
import { DialogFields } from '@/components/ui/Panel';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { Delete02Icon, PencilIcon, PlusIcon, RotateCcwIcon } from '@hugeicons/core-free-icons';
import { ADAPTER_DEFINITIONS, type AdapterKind } from '@hfi/shared';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassButton } from '@/components/liquid-glass';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger,
} from '@/components/liquid-glass/glass-accordion';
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
import { PageHeader, Panel, SlotMeter, StatusPill } from '@/components/ui/Panel';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatRelativeUntil } from '@/lib/format';
import { useTheme } from '@/lib/theme';

interface ProviderItem {
  id: string;
  name: string;
  kind: AdapterKind;
  baseUrl: string;
  adminUrl: string;
  authMode: 'bearer' | 'x-api-key' | 'custom_header' | 'none';
  hasSecret: boolean;
  adapterConfig: {
    passMagpieSession?: boolean;
    stripTemperature?: boolean;
    defaultEffort?: string;
    timeoutMs?: number;
  };
  status: 'active' | 'disabled';
  discoveredModels: string[];
  lastSyncAt: string | null;
}

interface AccountItem {
  id: string;
  providerId: string;
  label: string;
  weight: number;
  priority: number;
  maxConcurrency: number;
  healthStatus: 'healthy' | 'cooldown' | 'exhausted' | 'disabled';
  cooldownUntil: string | null;
  lastError: string | null;
  note: string;
  inflight: number;
}

export function ProvidersPage() {
  const qc = useQueryClient();
  const [theme] = useTheme();
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'magpie' | 'official' | 'relay'>('all');

  const [providerOpen, setProviderOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<ProviderItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProviderItem | null>(null);

  const [pName, setPName] = useState('');
  const [pKind, setPKind] = useState<AdapterKind>('magpie_gateway');
  const [pBaseUrl, setPBaseUrl] = useState('http://127.0.0.1:3425/v1');
  const [pAdminUrl, setPAdminUrl] = useState('http://127.0.0.1:3430');
  const [pSecret, setPSecret] = useState('');
  const [pStatus, setPStatus] = useState<'active' | 'disabled'>('active');
  const [stripTemp, setStripTemp] = useState(true);
  const [passSession, setPassSession] = useState(true);

  const [accountOpen, setAccountOpen] = useState(false);
  const [aProviderId, setAProviderId] = useState('');
  const [aLabel, setALabel] = useState('');
  const [aConcurrency, setAConcurrency] = useState(2);
  const [aWeight, setAWeight] = useState(100);
  const [aPriority, setAPriority] = useState(10);
  const [aNote, setANote] = useState('');

  const providersQuery = useQuery({
    queryKey: ['admin-providers'],
    queryFn: () => apiRequest<ProviderItem[]>('/api/v1/admin/providers'),
  });

  const accountsQuery = useQuery({
    queryKey: ['admin-accounts'],
    queryFn: () => apiRequest<AccountItem[]>('/api/v1/admin/accounts'),
    refetchInterval: 10000,
  });

  const resetCooldownMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/admin/accounts/${id}/reset-cooldown`, { method: 'POST' }),
    onSuccess: () => {
      toast({ title: t("冷却已解除"), description: t("账号已恢复调度资格") });
      void qc.invalidateQueries({ queryKey: ['admin-accounts'] });
    },
  });

  const deleteProviderMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/admin/providers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ title: t("已删除提供商及其下属账号槽位") });
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ['admin-providers'] });
      void qc.invalidateQueries({ queryKey: ['admin-accounts'] });
    },
  });

  const providers = providersQuery.data?.data ?? [];
  const accounts = accountsQuery.data?.data ?? [];

  const filteredProviders = providers.filter((p) => {
    if (categoryFilter === 'all') return true;
    return ADAPTER_DEFINITIONS[p.kind].category === categoryFilter;
  });

  const openAddProvider = () => {
    setEditingProvider(null);
    setPName('');
    setPKind('magpie_gateway');
    setPBaseUrl(ADAPTER_DEFINITIONS.magpie_gateway.defaultBaseUrl);
    setPAdminUrl(ADAPTER_DEFINITIONS.magpie_gateway.defaultAdminUrl ?? '');
    setPSecret('');
    setPStatus('active');
    setStripTemp(true);
    setPassSession(true);
    setProviderOpen(true);
  };

  const openEditProvider = (p: ProviderItem) => {
    setEditingProvider(p);
    setPName(p.name);
    setPKind(p.kind);
    setPBaseUrl(p.baseUrl);
    setPAdminUrl(p.adminUrl);
    setPSecret('');
    setPStatus(p.status);
    setStripTemp(p.adapterConfig.stripTemperature !== false);
    setPassSession(p.adapterConfig.passMagpieSession !== false);
    setProviderOpen(true);
  };

  const handleKindChange = (next: string | null) => {
    if (!next) return;
    const k = next as AdapterKind;
    setPKind(k);
    if (!editingProvider) {
      const def = ADAPTER_DEFINITIONS[k];
      setPBaseUrl(def.defaultBaseUrl);
      setPAdminUrl(def.defaultAdminUrl ?? '');
    }
  };

  const handleSaveProvider = async () => {
    const payload = {
      name: pName.trim() || `${ADAPTER_DEFINITIONS[pKind].label} Node`,
      kind: pKind,
      baseUrl: pBaseUrl.trim(),
      adminUrl: pAdminUrl.trim(),
      authMode: pKind === 'anthropic_compat' ? 'x-api-key' : 'bearer',
      ...(pSecret.trim() ? { secret: pSecret.trim() } : {}),
      ...(editingProvider ? { status: pStatus } : {}),
      adapterConfig: {
        stripTemperature: stripTemp,
        passMagpieSession: passSession,
        defaultEffort: 'medium',
      },
    };

    if (editingProvider) {
      await apiRequest(`/api/v1/admin/providers/${editingProvider.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      toast({ title: t("提供商配置已更新") });
    } else {
      await apiRequest('/api/v1/admin/providers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast({ title: t("提供商已创建") });
    }

    setProviderOpen(false);
    void qc.invalidateQueries({ queryKey: ['admin-providers'] });
  };

  const handleCreateAccount = async () => {
    await apiRequest('/api/v1/admin/accounts', {
      method: 'POST',
      body: JSON.stringify({
        providerId: aProviderId || providers[0]?.id,
        label: aLabel.trim() || 'AWS-Quick-Slot',
        maxConcurrency: aConcurrency,
        weight: aWeight,
        priority: aPriority,
        note: aNote.trim(),
      }),
    });
    setAccountOpen(false);
    setALabel('');
    setANote('');
    toast({ title: t("上游账号槽位已添加") });
    void qc.invalidateQueries({ queryKey: ['admin-accounts'] });
  };

  return (
    <div>
      <PageHeader
        title={t("服务商与账号")}
        actions={
          <>
            <GlassButton
              size="md"
              material="tinted"
              className="bg-stage text-foreground"
              disabled={!providers.length}
              onClick={() => {
                setAProviderId(providers[0]?.id ?? '');
                setAccountOpen(true);
              }}
            >
              <HugeiconsIcon icon={PlusIcon} size={16} />
              {t("新增账号")}
            </GlassButton>
            <GlassButton
              size="md"
              material="tinted"
              className="bg-primary text-white"
              onClick={openAddProvider}
            >
              <HugeiconsIcon icon={PlusIcon} size={16} />
              {t("新增服务商")}
            </GlassButton>
          </>
        }
      />

      {/* Category Filter Bar */}
      <div className="mb-5">
        <PlatformTabs
          aria-label={t("适配器分类筛选")}
          value={categoryFilter}
          onValueChange={setCategoryFilter}
          options={[
            { value: 'all', label: t("全部") },
            { value: 'magpie', label: 'Magpie' },
            { value: 'official', label: t("直连") },
            { value: 'relay', label: t("中转") },
          ]}
        />
      </div>

      {providersQuery.isError || accountsQuery.isError ? (
        <p role="alert" className="py-4 text-sm text-[var(--status-err)]">
          {providersQuery.isError ? t('服务商加载失败') : t('账号加载失败')}
          <button className="ml-3 cursor-pointer text-brand" onClick={() => {
            if (providersQuery.isError) void providersQuery.refetch();
            if (accountsQuery.isError) void accountsQuery.refetch();
          }}>{t('重试')}</button>
        </p>
      ) : providersQuery.isLoading || accountsQuery.isLoading || !filteredProviders.length ? (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          {providersQuery.isLoading || accountsQuery.isLoading ? t('正在加载…') : t('暂无服务商')}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-4">
        {filteredProviders.map((p) => {
          const def = ADAPTER_DEFINITIONS[p.kind];
          const pAccounts = accounts.filter((a) => a.providerId === p.id)
            .sort((a, b) => Number(a.healthStatus === 'healthy') - Number(b.healthStatus === 'healthy'));
          return (
            <Panel key={p.id} skipGlass className="p-4 sm:p-5 wrap-anywhere">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">{p.name}</h2>
                    <StatusPill label={def.label} tone={def.category === 'magpie' ? 'info' : 'neutral'} />
                    <StatusPill
                      label={p.status === 'active' ? t("启用") : t("停用")}
                      tone={p.status === 'active' ? 'ok' : 'neutral'}
                    />
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-[var(--muted-foreground)]">
                    {p.baseUrl}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="bg-stage text-foreground"
                    aria-label={t("同步 {0} 模型", p.name)}
                    onClick={async () => {
                      try {
                        const res = await apiRequest<{ discoveredModels: string[] }>(
                          `/api/v1/admin/providers/${p.id}/sync`,
                          { method: 'POST' },
                        );
                        toast({
                          title: t("{0} 同步完成", p.name),
                          description: t("发现 {0} 个模型", res.data.discoveredModels.length),
                        });
                        void qc.invalidateQueries({ queryKey: ['admin-providers'] });
                      } catch {
                        toast.error({ title: t("模型同步失败，请检查服务商配置。") });
                      }
                    }}
                  >
                    {t("同步模型")}
                  </GlassButton>

                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="bg-stage text-foreground"
                    aria-label={t("探测 {0} 连通性", p.name)}
                    onClick={async () => {
                      try {
                        const res = await apiRequest<{ ok: boolean; latencyMs: number; message: string }>(
                          `/api/v1/admin/providers/${p.id}/test`,
                          { method: 'POST' },
                        );
                        toast({
                          title: res.data.ok ? t("{0} 连接正常", p.name) : t("{0} 连接失败", p.name),
                          description: `${res.data.latencyMs}ms · ${res.data.message}`,
                        });
                      } catch {
                        toast.error({ title: t("连接测试失败，请稍后重试。") });
                      }
                    }}
                  >
                    {t("测试连接")}
                  </GlassButton>

                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="bg-stage text-foreground"
                    onClick={() => openEditProvider(p)}
                    title={t('编辑 {0}', p.name)}
                    aria-label={t("编辑 {0}", p.name)}
                  >
                    <HugeiconsIcon icon={PencilIcon} size={14} />
                  </GlassButton>

                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="bg-stage text-[var(--status-err)]"
                    onClick={() => setDeleteTarget(p)}
                    title={t('删除 {0}', p.name)}
                    aria-label={t("删除 {0}", p.name)}
                  >
                    <HugeiconsIcon icon={Delete02Icon} size={14} />
                  </GlassButton>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {p.discoveredModels.map((m) => (
                  <span
                    key={m}
                    className="rounded-lg border border-[var(--border)] bg-[var(--muted)] px-2 py-0.5 font-mono text-[11px]"
                  >
                    {m}
                  </span>
                ))}
              </div>

              {pAccounts.length > 0 ? (
                <div className="mt-4 divide-y divide-border border-y border-border">
                  {pAccounts.map((acc) => {
                    const isCooling = acc.healthStatus === 'cooldown';
                    return (
                      <div
                        key={acc.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-ui sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_12rem]"
                      >
                        <div className="min-w-0 sm:contents">
                          <div className="font-medium">{acc.label}</div>
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
                            <SlotMeter
                              inflight={acc.inflight}
                              maxConcurrency={acc.maxConcurrency}
                              cooling={isCooling}
                            />
                            <span>{t("优先级")} {acc.priority}</span>
                            <span>{t("权重")} {acc.weight}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          {isCooling ? (
                            <>
                              <StatusPill
                                label={t("冷却 {0}", formatRelativeUntil(acc.cooldownUntil))}
                                tone="warn"
                              />
                              <GlassButton
                                size="sm"
                                material="tinted"
                                className="bg-[var(--stage)] text-[var(--foreground)]"
                                onClick={() => resetCooldownMutation.mutate(acc.id)}
                              >
                                <HugeiconsIcon icon={RotateCcwIcon} size={13} />
                                {t("解除")}
                              </GlassButton>
                            </>
                          ) : acc.healthStatus === 'exhausted' ? (
                            <StatusPill label={t('额度耗尽')} tone="err" />
                          ) : acc.healthStatus === 'disabled' ? (
                            <StatusPill label={t('已停用')} />
                          ) : (
                            <StatusPill label={t("健康")} tone="ok" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{t("最近同步：")}{formatDateTime(p.lastSyncAt)}</span>
                <span>{p.hasSecret ? t("已加密保存凭据") : t("无密钥 / 模拟模式")}</span>
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Linux Magpie + AWS Quick Headless SOP over optical glass backdrop */}
      <div className="mt-6 wrap-anywhere">
        <GlassAccordion variant="tiles">
          <GlassAccordionItem value="linux-magpie-sop">
            <GlassAccordionTrigger>{t("Magpie 部署指南")}</GlassAccordionTrigger>
            <GlassAccordionContent>
              <ol className="list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                <li>
                  {t("在 Linux 启动")}{' '}
                  <code className="font-mono text-[var(--foreground)]">ghcr.io/yetone/magpie:latest</code>
                  {t("（容器内监听 3425/3430，建议只绑定")} <code className="font-mono">127.0.0.1</code>）。
                </li>
                <li>
                  {t("本地执行")}{' '}
                  <code className="font-mono text-[var(--foreground)]">
                    ssh -L 3430:127.0.0.1:3430 user@your-linux
                  </code>{' '}
                  {t("打开 Magpie Web UI，在插件页安装")} <code className="font-mono">magpie-aws-quick</code>。
                </li>
                <li>
                  {t("多账号防串号：始终在")}<strong>{t("浏览器无痕窗口")}</strong>{t("打开远程 OAuth 登录地址，将")}{' '}
                  <code className="font-mono">127.0.0.1</code> {t("回调完整 URL 粘贴回 Magpie 完成绑定。")}
                </li>
                <li>
                  {t("单 AWS Quick 账号并发硬上限为")} <strong>2</strong>{t("，建议挂载多个账号槽位并启用")}{' '}
                  <code className="font-mono">least_inflight</code>{t("，429 时自动触发冷却并在首字前切至备用号。")}
                </li>
              </ol>
            </GlassAccordionContent>
          </GlassAccordionItem>
        </GlassAccordion>
      </div>

      {/* Add / Edit Provider Dialog */}
      <GlassDialog open={providerOpen} onOpenChange={setProviderOpen}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{editingProvider ? t("编辑服务商") : t("新增服务商")}</GlassDialogTitle>
          <GlassDialogDescription>{t("选择服务类型并填写连接地址。")}</GlassDialogDescription>

          <DialogFields>
            <GlassSelect
              label={t("服务类型")}
              className="w-full"
              value={pKind}
              onValueChange={handleKindChange}
              options={Object.values(ADAPTER_DEFINITIONS).map((def) => ({
                value: def.kind,
                label: def.label,
              }))}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("服务商名称")}
              value={pName}
              onChange={(e) => setPName(e.target.value)}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("服务地址")}
              value={pBaseUrl}
              onChange={(e) => setPBaseUrl(e.target.value)}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("管理地址（选填）")}
              value={pAdminUrl}
              onChange={(e) => setPAdminUrl(e.target.value)}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              type="password"
              placeholder={editingProvider ? t("留空保持原密钥不变") : t("API Key / PROXY_TOKEN（可留空）")}
              value={pSecret}
              onChange={(e) => setPSecret(e.target.value)}
            />
            <div className="flex flex-col gap-2.5 pt-1">
              {editingProvider ? (
                <Switch
                  size="sm"
                  theme={theme}
                  color="#3291FF"
                  label={t("启用服务商")}
                  checked={pStatus === 'active'}
                  onChange={(on) => setPStatus(on ? 'active' : 'disabled')}
                />
              ) : null}
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("保持会话线路")}
                checked={passSession}
                onChange={setPassSession}
              />
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("忽略温度参数")}
                checked={stripTemp}
                onChange={setStripTemp}
              />
            </div>
          </DialogFields>

          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
            <DialogAction variant="solid" action={handleSaveProvider}>
              {t("保存")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Add Account Slot Dialog */}
      <GlassDialog open={accountOpen} onOpenChange={setAccountOpen}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{t("新增账号")}</GlassDialogTitle>
          <GlassDialogDescription>{t("针对 AWS Quick 账号建议将最大并发保持在 2 以内。")}</GlassDialogDescription>

          <DialogFields>
            <GlassSelect
              label={t("所属服务商")}
              className="w-full"
              value={aProviderId}
              onValueChange={(v) => v && setAProviderId(v)}
              options={providers.map((p) => ({ value: p.id, label: p.name }))}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("账号槽位别名（如 AWS-Quick-04）")}
              value={aLabel}
              onChange={(e) => setALabel(e.target.value)}
            />
            <RangeSlider
              label={t("最大并发数")}
              min={1}
              max={16}
              step={1}
              value={aConcurrency}
              onChange={setAConcurrency}
              color="#3291FF"
              theme={theme}
              showValue
            />
            <RangeSlider
              label={t("调度优先级（越小越优先）")}
              min={1}
              max={100}
              step={1}
              value={aPriority}
              onChange={setAPriority}
              color="#3291FF"
              theme={theme}
              showValue
            />
            <RangeSlider
              label={t("权重")}
              min={10}
              max={200}
              step={10}
              value={aWeight}
              onChange={setAWeight}
              color="#3291FF"
              theme={theme}
              showValue
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("备注（如 个人 Social 登录号）")}
              value={aNote}
              onChange={(e) => setANote(e.target.value)}
            />
          </DialogFields>

          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
            <DialogAction variant="solid" action={handleCreateAccount}>
              {t("添加槽位")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Delete Provider Alert */}
      <GlassDialog alert open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{t("删除上游提供商？")}</GlassDialogTitle>
          <GlassDialogDescription>
            {t("将移除")} <span className="font-semibold">{deleteTarget?.name}</span> {t("及其关联账号槽位。")}
          </GlassDialogDescription>
          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("保留")}</DialogAction>
            <DialogAction
              variant="solid"
              onClick={() => deleteTarget && deleteProviderMutation.mutate(deleteTarget.id)}
            >
              {t("确认删除")}
            </DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
