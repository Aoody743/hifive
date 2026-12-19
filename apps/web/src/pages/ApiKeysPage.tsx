import { apiOrigin } from '../lib/apiOrigin.ts';
import { DialogAction } from '@/components/ui/DialogAction';
import { t, useLanguage } from '@/lib/locale';
import { DialogFields } from '@/components/ui/Panel';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { CopyIcon, MoreHorizontalIcon, PlusIcon } from '@hugeicons/core-free-icons';
import {
  GlassDropdownMenu,
  GlassDropdownMenuTrigger,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
} from '@/components/liquid-glass/glass-dropdown-menu';
import { GlassButton, GlassSlideToConfirm } from '@/components/liquid-glass';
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
import { toast } from '@/components/liquid-glass/glass-toast';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/lib/theme';

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  status: 'active' | 'disabled';
  rpmLimit: number;
  tpmLimit: number;
  allowedModels: string[];
  lastUsedAt: string | null;
  createdAt: string;
}

interface CatalogModel {
  publicModelId: string;
  displayName: string;
}

export function ApiKeysPage() {
  const en = useLanguage() === 'en';
  const qc = useQueryClient();
  const [theme] = useTheme();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<ApiKeyItem | null>(null);
  const [name, setName] = useState('');
  const [rpmLimit, setRpmLimit] = useState('60');
  const [tpmLimit, setTpmLimit] = useState('300000');
  const [allowedModels, setAllowedModels] = useState<string[]>([]);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ApiKeyItem | null>(null);

  const keysQuery = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiRequest<ApiKeyItem[]>('/api/v1/keys'),
  });

  const catalogQuery = useQuery({
    queryKey: ['models-catalog', 'api'],
    queryFn: () => apiRequest<CatalogModel[]>('/api/v1/models/catalog?scope=api'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      apiRequest(`/api/v1/keys/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });

  const openCreateModal = () => {
    setAdvanced(false);
    setEditingKey(null);
    setRevealedKey(null);
    setName('');
    setRpmLimit('60');
    setTpmLimit('300000');
    setAllowedModels([]);
    setCreateOpen(true);
  };

  const openEditModal = (item: ApiKeyItem) => {
    setAdvanced(false);
    setEditingKey(item);
    setRevealedKey(null);
    setName(item.name);
    setRpmLimit(String(item.rpmLimit));
    setTpmLimit(String(item.tpmLimit));
    setAllowedModels(item.allowedModels);
    setCreateOpen(true);
  };

  const toggleAllowedModel = (modelId: string, checked: boolean) => {
    setAllowedModels((prev) =>
      checked ? Array.from(new Set([...prev, modelId])) : prev.filter((id) => id !== modelId),
    );
  };

  const handleSaveKey = async () => {
    const payload = {
      name: name.trim() || t("我的应用"),
      rpmLimit: Math.max(1, Number(rpmLimit) || 60),
      tpmLimit: Math.max(1000, Number(tpmLimit) || 300000),
      allowedModels,
    };

    if (editingKey) {
      await apiRequest(`/api/v1/keys/${editingKey.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setCreateOpen(false);
      toast({ title: t("密钥已更新") });
      void qc.invalidateQueries({ queryKey: ['api-keys'] });
      return;
    }

    const res = await apiRequest<ApiKeyItem & { rawKey: string }>('/api/v1/keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setRevealedKey(res.data.rawKey);
    void qc.invalidateQueries({ queryKey: ['api-keys'] });
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: label });
    } catch {
      toast({ title: t("无法自动复制，请选中文字手动复制。") });
    }
  };

  const keys = keysQuery.data?.data ?? [];
  const models = catalogQuery.data?.data ?? [];
  const gatewayOrigin = `${apiOrigin || window.location.origin}/v1`;
  const agentPrompt = en
    ? `Configure this client to use HiFive. Keep existing settings and read HIFIVE_API_KEY from the environment. Never print or save the key in plain text.
Use GET ${gatewayOrigin}/models with Bearer authentication to find an allowed model. Choose the client's native protocol:
• OpenAI Responses — base URL ${gatewayOrigin}, POST /responses, Bearer authentication.
• Anthropic Messages — base URL ${apiOrigin || window.location.origin}, POST /v1/messages, x-api-key and anthropic-version: 2023-06-01.
Avoid duplicating /v1. Verify with a short request and report the protocol, model and result.`
    : `请将当前客户端接入 HiFive，保留原有配置。从环境变量 HIFIVE_API_KEY 读取密钥，不要显示或明文保存密钥。
用 Bearer 认证请求 GET ${gatewayOrigin}/models，选择当前密钥可用的模型。按客户端原生支持的协议配置：
• OpenAI Responses 使用 ${gatewayOrigin} 作为基础地址，向 /responses 发送 POST 请求，使用 Bearer 认证。
• Anthropic Messages 使用 ${apiOrigin || window.location.origin} 作为基础地址，向 /v1/messages 发送 POST 请求，设置 x-api-key 和 anthropic-version: 2023-06-01。
确保路径中只有一个 /v1。发送一条简短请求验证连接，告诉我使用的协议、模型和验证结果。`;

  return (
    <div className="campus-page connect-page">
      <header className="campus-heading">
        <h1>{t('接入')}</h1>
        <div className="campus-actions">
          <GlassButton
            size="md"
            material="tinted"
            className="campus-primary"
            onClick={openCreateModal}
          >
            <HugeiconsIcon icon={PlusIcon} size={16} />
            {t("创建密钥")}
          </GlassButton>
        </div>
      </header>
      <h2 className="border-b border-border pb-3 text-lg font-semibold">{t("我的密钥")}</h2>
      {!keys.length && (
        <p role="status" className="py-6 text-body-sm text-muted-foreground">
          {keysQuery.isLoading
            ? t("正在读取…")
            : keysQuery.isError
              ? t("密钥加载失败，请刷新重试。")
              : t("还没有密钥")}
        </p>
      )}
      <ul className="divide-y divide-border">
        {keys.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-body font-medium wrap-anywhere">{item.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{item.keyPrefix}…</span>
              </div>
              <p className="mt-1 text-ui text-muted-foreground tabular-nums">
                {item.lastUsedAt ? t("上次使用 {0}", formatDateTime(item.lastUsedAt)) : t("尚未使用")}
              </p>
            </div>
            <div className="key-controls ml-auto flex items-center gap-4">
              <Switch
                theme={theme}
                color="#3291FF"
                checked={item.status === 'active'}
                label={item.status === 'active' ? t("已启用") : t("已停用")}
                onChange={(on) => toggleMutation.mutate({ id: item.id, status: on ? 'active' : 'disabled' })}
              />
              <GlassDropdownMenu>
                <GlassDropdownMenuTrigger aria-label={t("管理 {0}", item.name)} title={t("管理密钥")}>
                  <HugeiconsIcon icon={MoreHorizontalIcon} />
                </GlassDropdownMenuTrigger>
                <GlassDropdownMenuContent align="end">
                  <GlassDropdownMenuItem onSelect={() => openEditModal(item)}>{t("编辑密钥")}</GlassDropdownMenuItem>
                  <GlassDropdownMenuItem destructive onSelect={() => setDeleteTarget(item)}>
                    {t("撤销密钥")}
                  </GlassDropdownMenuItem>
                </GlassDropdownMenuContent>
              </GlassDropdownMenu>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-4 border-y border-border py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
          <h2 className="text-sm font-medium">{t('服务地址')}</h2>
          <code className="text-sm break-all text-muted-foreground">{gatewayOrigin}</code>
        </div>
        <button type="button" className="shell-icon ml-auto shrink-0" title={t('复制地址')} aria-label={t('复制地址')}
          onClick={() => void copyText(gatewayOrigin, t('地址已复制'))}>
          <HugeiconsIcon icon={CopyIcon} size={18} />
        </button>
      </div>
      <section className="mt-8">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{en ? 'Agent prompt' : 'Agent 提示词'}</h2>
          <button type="button" className="browse-courses" onClick={() => void copyText(agentPrompt, t('提示词已复制'))}>
            <HugeiconsIcon icon={CopyIcon} size={16} />{t('复制提示词')}
          </button>
        </div>
        <p className="rounded-lg bg-muted p-5 text-sm leading-6 whitespace-pre-line wrap-anywhere">{agentPrompt}</p>
      </section>

      {/* Create / Edit Key Dialog */}
      <GlassDialog
        open={createOpen}
        onOpenChange={(open) => {
          if (saving) return;
          if (!open) setRevealedKey(null);
          setCreateOpen(open);
        }}
      >
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>
            {revealedKey ? t("请保存密钥") : editingKey ? t("编辑密钥") : t("创建密钥")}
          </GlassDialogTitle>
          <GlassDialogDescription>
            {revealedKey
              ? t("关闭后就看不到完整密钥了。请保存到安全的地方，不要发给他人。")
              : t("此密钥用于调用模型 API，可随时停用或撤销。")}
          </GlassDialogDescription>

          <DialogFields>
            {revealedKey ? (
              <div className="py-1">
                <div className="break-all font-mono text-xs text-[var(--foreground)]">{revealedKey}</div>
                <div className="mt-3">
                  <GlassButton
                    size="md"
                    material="tinted"
                    className="bg-primary text-white"
                    onClick={() => void copyText(revealedKey, t("密钥已复制"))}
                  >
                    <HugeiconsIcon icon={CopyIcon} size={15} />
                    {t("复制密钥")}
                  </GlassButton>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div>
                  <div className="mb-1 text-xs font-medium opacity-75">{t("应用名称")}</div>
                  <PlatformInput
                    size="md"
                    className="w-full"
                    aria-label={t("应用名称")}
                    placeholder={t("例如：我的笔记应用")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <GlassButton
                  size="sm"
                  material="tinted"
                  className="self-start bg-stage text-foreground"
                  aria-expanded={advanced}
                  onClick={() => setAdvanced(!advanced)}
                >
                  {advanced ? t("收起高级设置") : t("高级设置")}
                </GlassButton>
                {advanced && (
                  <>
                    <div className="grid grid-cols-1 gap-2.5 min-[440px]:grid-cols-2">
                      <div>
                        <div className="mb-1 text-xs font-medium opacity-75">{t("每分钟次数")}</div>
                        <PlatformInput
                          size="md"
                          clearable={false}
                          className="w-full"
                          type="number"
                          aria-label={t("每分钟次数")}
                          placeholder="60"
                          value={rpmLimit}
                          onChange={(e) => setRpmLimit(e.target.value)}
                        />
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-medium opacity-75">{t("每分钟用量（词元）")}</div>
                        <PlatformInput
                          size="md"
                          clearable={false}
                          className="w-full"
                          type="number"
                          aria-label={t("每分钟用量（词元）")}
                          placeholder="300000"
                          value={tpmLimit}
                          onChange={(e) => setTpmLimit(e.target.value)}
                        />
                      </div>
                    </div>

                    {models.length > 0 ? (
                      <div className="pt-1">
                        <div className="mb-2.5 text-xs font-medium text-[var(--muted-foreground)]">
                          {t("可用模型（不选则全部可用）")}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {models.map((m) => (
                            <Checkbox
                              key={m.publicModelId}
                              size="sm"
                              theme={theme}
                              color="#3291FF"
                              label={m.displayName || m.publicModelId}
                              checked={allowedModels.includes(m.publicModelId)}
                              onChange={(checked) => toggleAllowedModel(m.publicModelId, checked)}
                            />
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            )}
          </DialogFields>

          <GlassDialogFooter>
            <DialogAction disabled={saving} variant={revealedKey ? 'solid' : 'quiet'}>
              {revealedKey ? t("我已妥善保存") : t("取消")}
            </DialogAction>
            {!revealedKey ? (
              editingKey ? (
                <DialogAction variant="solid" action={handleSaveKey}>
                  {t("保存修改")}
                </DialogAction>
              ) : (
                <DialogAction
                  variant="solid"
                  disabled={saving}
                  onClick={async (e) => {
                    e.preventDefault();
                    setSaving(true);
                    try {
                      await handleSaveKey();
                    } catch {
                      toast({ title: t("创建失败，请重试。") });
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  {saving ? t("正在创建…") : t("创建密钥")}
                </DialogAction>
              )
            ) : null}
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Revoke Alert Dialog using GlassSlideToConfirm */}
      <GlassDialog alert open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{t("撤销密钥？")}</GlassDialogTitle>
          <GlassDialogDescription>
            {t("使用「")}{deleteTarget?.name}{t("」的应用将无法继续连接。撤销后无法恢复。")}
          </GlassDialogDescription>
          <div className="py-2">
            <GlassSlideToConfirm
              size="md"
              fillClassName="bg-[#b4234a] text-white"
              pendingLabel={t("正在撤销...")}
              successLabel={t("已撤销")}
              onConfirm={async () => {
                if (!deleteTarget) return;
                await apiRequest(`/api/v1/keys/${deleteTarget.id}`, { method: 'DELETE' });
                toast({ title: t("密钥 已撤销"), description: t("使用这把密钥的应用将无法继续连接。") });
                setDeleteTarget(null);
                void qc.invalidateQueries({ queryKey: ['api-keys'] });
              }}
            >
              {t("滑动以确认永久撤销")}
            </GlassSlideToConfirm>
          </div>
          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
