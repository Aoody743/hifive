import { DialogAction } from '@/components/ui/DialogAction';
import { t, useLanguage } from '@/lib/locale';
import { DialogFields } from '@/components/ui/Panel';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { CopyIcon, Search01Icon } from '@hugeicons/core-free-icons';
import type { PublicUser } from '@hfi/shared';
import {
  GlassActionButton,
  GlassButton,
  GlassSlideToConfirm,
} from '@/components/liquid-glass';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { PlatformInput } from '@/components/ui/PlatformInput';
import { toast } from '@/components/liquid-glass/glass-toast';
import { PageHeader, Panel, StatusPill } from '@/components/ui/Panel';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { formatDateTime, formatUsd } from '@/lib/format';
import { PageControls } from '@/components/ui/PageControls';
import './admin-lists.css';

interface TransactionItem {
  id: string;
  type: 'consume' | 'admin_adjust' | 'redeem' | 'refund';
  amount: number;
  balanceAfter: number;
  refTraceId: string | null;
  note: string;
  createdAt: string;
}

interface RedemptionItem {
  id: string;
  codePrefix: string;
  rawCodeHint?: string;
  creditAmount: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  createdAt: string;
}

export function UsersBillingPage({ isAdmin = false }: { isAdmin?: boolean }) {
  const qc = useQueryClient();
  const en = useLanguage() === 'en';
  const { user, refreshUser } = useAuthStore();
  const [tab, setTab] = useState<'wallet' | 'users' | 'codes'>(isAdmin ? 'users' : 'wallet');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | 'consume' | 'redeem' | 'admin_adjust'>('all');
  const [txPage, setTxPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<PublicUser | null>(null);

  const [redeemCode, setRedeemCode] = useState('');
  const [creditTarget, setCreditTarget] = useState<PublicUser | null>(null);
  const [creditAmount, setCreditAmount] = useState('25');
  const [creditNote, setCreditNote] = useState(t("管理员手动充值"));

  const [genAmount, setGenAmount] = useState('10');
  const [genCount, setGenCount] = useState('3');
  const [lastBatchCodes, setLastBatchCodes] = useState<string[]>([]);

  const txQuery = useQuery({
    queryKey: ['billing-tx', user?.id, txFilter, txPage],
    enabled: !isAdmin,
    queryFn: () =>
      apiRequest<TransactionItem[]>(
        `/api/v1/billing/transactions?type=${txFilter}&page=${txPage}&pageSize=6`,
      ),
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    enabled: isAdmin && tab === 'users',
    queryFn: () => apiRequest<PublicUser[]>('/api/v1/admin/users'),
  });

  const codesQuery = useQuery({
    queryKey: ['admin-codes'],
    enabled: isAdmin && tab === 'codes',
    queryFn: () => apiRequest<RedemptionItem[]>('/api/v1/admin/redemption-codes'),
  });

  const toggleUserMutation = useMutation({
    mutationFn: (target: PublicUser) =>
      apiRequest(`/api/v1/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: target.status === 'active' ? 'suspended' : 'active' }),
      }),
    onSuccess: async (_, target) => {
      const active = target.status !== 'active';
      toast({ title: `${target.username} · ${active ? t('已启用') : t('已停用')}` });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (_, target) => toast({ title: en ? `Could not update ${target.username}. Try again.` : `未能更新 ${target.username} 的状态，请重试。` }),
  });

  const handleRedeem = async () => {
    const res = await apiRequest<{ credited: number; creditBalance: number }>('/api/v1/billing/redeem', {
      method: 'POST',
      body: JSON.stringify({ code: redeemCode.trim() }),
    });
    setRedeemCode('');
    setTxFilter('all');
    setTxPage(1);
    toast({
      title: t("兑换成功"),
      description: t("已入账 {0}，当前余额 {1}", formatUsd(res.data.credited, 2), formatUsd(res.data.creditBalance, 2)),
    });
    await refreshUser();
    void qc.invalidateQueries({ queryKey: ['billing-tx'] });
  };

  const handleAdjustCredit = async () => {
    if (!creditTarget) return;
    await apiRequest(`/api/v1/admin/users/${creditTarget.id}/credit`, {
      method: 'POST',
      body: JSON.stringify({
        amount: Number(creditAmount),
        note: creditNote.trim() || 'Manual credit adjustment',
      }),
    });
    setCreditTarget(null);
    toast({ title: t("用户额度已更新") });
    void qc.invalidateQueries({ queryKey: ['admin-users'] });
    void qc.invalidateQueries({ queryKey: ['billing-tx'] });
    await refreshUser();
  };

  const handleGenerateCodes = async () => {
    const res = await apiRequest<Array<{ rawCode: string }>>('/api/v1/admin/redemption-codes', {
      method: 'POST',
      body: JSON.stringify({
        creditAmount: Number(genAmount) || 10,
        count: Math.min(20, Math.max(1, Number(genCount) || 1)),
        maxUses: 1,
        expiresInDays: 90,
      }),
    });
    const list = res.data.map((r) => r.rawCode);
    setLastBatchCodes(list);
    toast({
      title: t("已生成 {0} 枚兑换码", list.length),
      description: t("示例：{0}", list[0]),
    });
    void qc.invalidateQueries({ queryKey: ['admin-codes'] });
  };

  const filteredTx = txQuery.data?.data ?? [];
  const term = search.trim().toLowerCase();
  const users = (usersQuery.data?.data ?? []).filter(u =>
    (!term || u.email.toLowerCase().includes(term) || `@${u.username}`.toLowerCase().includes(term)) &&
    (!role || u.role === role) && (!status || u.status === status));

  return (
    <div className="ops-list ops-users">
      <PageHeader
        title={isAdmin ? t("用户管理") : t("余额与账单")}
        actions={
          isAdmin ? (
            <PlatformTabs
              aria-label={t("管理视图")}
              value={tab}
              onValueChange={setTab}
              options={[
                { value: 'users', label: t("用户列表") },
                { value: 'codes', label: t("兑换码") },
              ]}
            />
          ) : null
        }
      />

      {tab === 'wallet' || !isAdmin ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="space-y-8">
            <Panel className="rounded-[20px] p-5">
              <div className="text-xs font-medium opacity-75">{t("可用余额")}</div>
              <div className="mt-1.5 text-[32px] leading-none font-semibold tabular-nums">
                {formatUsd(user?.creditBalance ?? 0, 2)}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-current/10 pt-2.5 text-xs opacity-75 tabular-nums">
                <span>{t("累计消费总额")}</span>
                <span className="font-mono">{formatUsd(user?.totalConsumed ?? 0, 4)}</span>
              </div>
            </Panel>

            <Panel skipGlass className="p-5">
              <h2 className="text-sm font-semibold">{t("兑换码充值")}</h2>
              <div className="mt-4 flex flex-col gap-3">
                <PlatformInput
                  size="lg"
                  className="w-full"
                  aria-label={t("兑换码")}
                  optics={{ shadow: 0.35, shadowOffset: 0.6 }}
                  placeholder={t("输入兑换码")}
                  value={redeemCode}
                  onChange={(e) => setRedeemCode(e.target.value)}
                />
                <div className="flex justify-end">
                  <GlassActionButton
                    size="lg"
                    material="tinted"
                    className="bg-primary text-white"
                    aria-label={t("确认兑换")}
                    disabled={!redeemCode.trim()}
                    pendingLabel={t("兑换中")}
                    successLabel={t("已入账")}
                    errorLabel={t("重新兑换")}
                    resetAfter={1800}
                    onAction={handleRedeem}
                    onActionError={(err) =>
                      toast({
                        title: t("兑换失败"),
                        description:
                          err instanceof Error && err.message.startsWith(t("兑换码"))
                            ? err.message
                            : t("请检查兑换码和网络连接后重试。"),
                      })
                    }
                  >
                    {t("确认兑换")}
                  </GlassActionButton>
                </div>
              </div>
            </Panel>
          </div>

          <Panel skipGlass className="overflow-hidden lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
              <h2 className="text-sm font-semibold">{t("收支明细")}</h2>
              <PlatformTabs
                aria-label={t("收支类型")}
                size="sm"
                value={txFilter}
                onValueChange={(value) => {
                  setTxFilter(value);
                  setTxPage(1);
                }}
                options={[
                  { value: 'all', label: t("全部") },
                  { value: 'consume', label: t("消费") },
                  { value: 'redeem', label: t("充值") },
                  { value: 'admin_adjust', label: t("调整") },
                ]}
              />
            </div>
            <ul className="divide-y divide-border px-5">
              {filteredTx.map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-2 py-4 text-sm">
                  <div>
                    <p>
                      {tx.type === 'consume'
                        ? t("使用费")
                        : tx.type === 'redeem'
                          ? t("兑换充值")
                          : tx.type === 'admin_adjust'
                            ? t("余额调整")
                            : t("退款")}
                    </p>
                    <time className="text-xs text-muted-foreground">{formatDateTime(tx.createdAt)}</time>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className={`font-mono ${tx.amount > 0 ? 'text-[var(--status-ok)]' : ''}`}>
                      {tx.amount >= 0 ? '+' : '-'}
                      {formatUsd(Math.abs(tx.amount), 6)}
                    </p>
                    <p className="text-xs text-muted-foreground">{t("余额")} {formatUsd(tx.balanceAfter, 4)}</p>
                  </div>
                </li>
              ))}
              {!filteredTx.length && (
                <li role="status" className="py-12 text-center text-sm text-muted-foreground">
                  {txQuery.isLoading
                    ? t("正在读取账单…")
                    : txQuery.isError
                      ? t("无法读取账单，请稍后重试。")
                      : t("还没有这类收支")}
                </li>
              )}
            </ul>
            <PageControls
              page={txPage}
              pages={Math.ceil((txQuery.data?.meta?.total ?? 0) / 6)}
              onChange={setTxPage}
            />
          </Panel>
        </div>
      ) : null}

      {tab === 'users' && isAdmin ? (
        <>
        <div className="ops-filters">
          <label>
            <HugeiconsIcon icon={Search01Icon} size={17} aria-hidden />
            <input type="search" aria-label={t('邮箱 / 用户名')} placeholder={en ? 'Search email or username' : '搜索邮箱或用户名'} value={search} onChange={e => setSearch(e.target.value)} />
          </label>
          <select aria-label={t('角色')} value={role} onChange={e => setRole(e.target.value)}>
            <option value="">{en ? 'All roles' : '全部角色'}</option>
            <option value="user">{t('普通用户')}</option>
            <option value="admin">{t('管理员')}</option>
            <option value="super_admin">{t('超级管理员')}</option>
          </select>
          <select aria-label={t('账号状态')} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">{t('全部状态')}</option>
            <option value="active">{t('正常')}</option>
            <option value="suspended">{en ? 'Suspended' : '已停用'}</option>
          </select>
          {user?.role === 'super_admin' && <button className="add-member" onClick={() => {
            setCreateError('');
            setCreating(true);
          }}>{en ? 'Add user' : '新增用户'}</button>}
        </div>
        <Panel skipGlass className="overflow-hidden">
          <div className="table-region">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("邮箱 / 用户名")}</th>
                  <th className="px-4 py-3 font-medium">{t("角色")}</th>
                  <th className="px-4 py-3 font-medium">{t("账号状态")}</th>
                  <th className="px-4 py-3 text-right font-medium">{t("可用余额")}</th>
                  <th className="px-4 py-3 text-right font-medium">{t("累计消耗")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("操作")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td data-label={t("邮箱 / 用户名")} className="px-5 py-3">
                      <div className="font-medium">{u.email}</div>
                      <div className="text-xs text-[var(--muted-foreground)]">@{u.username}</div>
                    </td>
                    <td data-label={t("角色")} className="px-4 py-3 text-xs">
                      {u.role === 'super_admin' ? t("超级管理员") : u.role === 'admin' ? t("管理员") : t("普通用户")}
                    </td>
                    <td data-label={t("账号状态")} className="px-4 py-3">
                      {u.id !== user?.id ? (
                        <button type="button" role="switch" className="ops-account-toggle"
                          aria-checked={u.status === 'active'} aria-label={`${u.username} · ${t('账号状态')}`}
                          disabled={toggleUserMutation.isPending}
                          onClick={() => u.status === 'active' ? setSuspendTarget(u) : toggleUserMutation.mutate(u)}>
                          {toggleUserMutation.isPending && toggleUserMutation.variables.id === u.id
                            ? (en ? 'Updating…' : '更新中…') : u.status === 'active' ? t('正常') : en ? 'Suspended' : '已停用'}
                        </button>
                      ) : (
                        <StatusPill
                          label={u.status === 'active' ? t("正常") : t("停用")}
                          tone={u.status === 'active' ? 'ok' : 'err'}
                        />
                      )}
                    </td>
                    <td data-label={t("可用余额")} className="px-4 py-3 text-right text-muted-foreground text-xs tabular-nums">
                      {formatUsd(u.creditBalance, 2)}
                    </td>
                    <td
                      data-label={t("累计消耗")}
                      className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[var(--muted-foreground)]"
                    >
                      {formatUsd(u.totalConsumed, 4)}
                    </td>
                    <td data-label={t("操作")} className="px-5 py-3 text-right">
                      <button className="cursor-pointer text-xs text-muted-foreground hover:text-foreground hover:underline" type="button"
                        aria-label={`${t('调额')} · ${u.username}`} onClick={() => { setCreditAmount(''); setCreditNote(t('管理员手动充值')); setCreditTarget(u); }}>
                        {t("调额")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {usersQuery.isError ? <div role="alert" className="ops-state">
            {en ? 'Could not load users.' : '用户列表加载失败。'}
            <button onClick={() => void usersQuery.refetch()}>{t('重试')}</button>
          </div> : !users.length && <div className="ops-state" role="status">
            {usersQuery.isPending ? t('正在加载…') : term || role || status ? <>
              {en ? 'No matching users.' : '没有符合条件的用户。'}
              <button onClick={() => {setSearch(''); setRole(''); setStatus('');}}>{en ? 'Clear filters' : '清除筛选'}</button>
            </> : en ? 'No users yet.' : '暂无用户。'}
          </div>}
        </Panel>
        </>
      ) : null}

      {creating && user?.role === 'super_admin' && <GlassDialog open onOpenChange={open => {
        if (!saving) setCreating(open);
      }}>
        <GlassDialogContent>
          <GlassDialogTitle>{en ? 'Add user' : '新增用户'}</GlassDialogTitle>
          <GlassDialogDescription>{en ? 'Any email domain is accepted. No verification email will be sent.' : '邮箱不限后缀，创建时不发送验证邮件。'}</GlassDialogDescription>
          <form onSubmit={async event => {
            event.preventDefault();
            if (saving) return;
            const data = new FormData(event.currentTarget);
            setSaving(true);
            setCreateError('');
            try {
              const result = await apiRequest<PublicUser>('/api/v1/admin/users', {
                method: 'POST', body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
              });
              setSearch(result.data.email);
              setRole('');
              setStatus('');
              setCreating(false);
              toast({ title: en ? 'User created' : '用户已创建' });
              void qc.invalidateQueries({ queryKey: ['admin-users'] });
            } catch (error) {
              setCreateError(error instanceof ApiClientError && error.status === 409
                ? (en ? 'This email is already registered.' : '该邮箱已被注册')
                : (en ? 'Could not create user. Check the email and password.' : '创建失败，请检查邮箱和密码后重试。'));
            } finally {
              setSaving(false);
            }
          }}>
            <div className="my-4 grid gap-4 text-sm">
              <label>{en ? 'Email' : '邮箱'}
                <input className="mt-2 block w-full rounded-lg border border-border px-3 py-2 text-base" name="email" type="email" autoComplete="off" required disabled={saving} />
              </label>
              <label>{en ? 'Password' : '密码'}
                <input className="mt-2 block w-full rounded-lg border border-border px-3 py-2 text-base" name="password" type="password" autoComplete="new-password" placeholder={en ? '8–128 characters' : '8 至 128 位'} required minLength={8} maxLength={128} disabled={saving} />
              </label>
              {createError && <p role="alert" className="text-[var(--status-err)]">{createError}</p>}
            </div>
            <GlassDialogFooter>
              <button type="button" className="cursor-pointer px-4" disabled={saving} onClick={() => setCreating(false)}>{t('取消')}</button>
              <button type="submit" className="add-member" disabled={saving}>{en ? 'Create user' : '创建用户'}</button>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>}

      <GlassDialog alert open={!!suspendTarget} onOpenChange={open => !open && setSuspendTarget(null)}>
        <GlassDialogContent>
          <GlassDialogTitle className="wrap-anywhere">{en ? `Suspend ${suspendTarget?.username}?` : `停用 ${suspendTarget?.username} 的账号？`}</GlassDialogTitle>
          <GlassDialogDescription className="wrap-anywhere">{suspendTarget?.email} {en ? 'will lose access until reactivated.' : '将无法登录，重新启用后恢复访问。'}</GlassDialogDescription>
          <GlassDialogFooter>
            <DialogAction>{t('取消')}</DialogAction>
            <DialogAction variant="solid" disabled={toggleUserMutation.isPending} action={async () => {
              if (suspendTarget) await toggleUserMutation.mutateAsync(suspendTarget);
            }}>{en ? 'Suspend account' : '停用账号'}</DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {tab === 'codes' && isAdmin ? (
        <div className="space-y-5">
          <Panel skipGlass className="p-5">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44">
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                  {t("单码面值 (USD)")}
                </div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  value={genAmount}
                  onChange={(e) => setGenAmount(e.target.value)}
                />
              </div>
              <div className="w-36">
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">{t("生成数量")}</div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  value={genCount}
                  onChange={(e) => setGenCount(e.target.value)}
                />
              </div>
              <GlassActionButton
                size="lg"
                material="tinted"
                className="bg-primary text-white"
                aria-label={t("批量生成兑换码")}
                pendingLabel={t("生成中")}
                successLabel={t("已生成")}
                resetAfter={1800}
                onAction={handleGenerateCodes}
              >
                {t("批量生成兑换码")}
              </GlassActionButton>
              {lastBatchCodes.length > 0 ? (
                <GlassButton
                  size="lg"
                  material="tinted"
                  className="bg-stage text-foreground"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(lastBatchCodes.join('\n'));
                      toast({ title: t("已复制本批 {0} 枚兑换码", lastBatchCodes.length) });
                    } catch {
                      toast({ title: en ? 'Could not copy codes.' : '无法复制兑换码。' });
                    }
                  }}
                >
                  <HugeiconsIcon icon={CopyIcon} size={15} />
                  {t("复制本批结果")}
                </GlassButton>
              ) : null}
            </div>
          </Panel>

          <Panel skipGlass className="overflow-hidden">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("兑换码 / 提示")}</th>
                  <th className="px-4 py-3 text-right font-medium">{t("面值")}</th>
                  <th className="px-4 py-3 text-right font-medium">{t("已使用 / 上限")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("创建时间")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(codesQuery.data?.data ?? []).map((c) => (
                  <tr key={c.id}>
                    <td data-label={t("兑换码 / 提示")} className="px-5 py-3 font-mono text-xs">
                      {c.rawCodeHint || c.codePrefix}
                    </td>
                    <td data-label={t("面值")} className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {formatUsd(c.creditAmount, 2)}
                    </td>
                    <td
                      data-label={t("已使用 / 上限")}
                      className="px-4 py-3 text-right font-mono text-xs tabular-nums"
                    >
                      {c.usedCount} / {c.maxUses}
                    </td>
                    <td
                      data-label={t("创建时间")}
                      className="px-5 py-3 text-right text-xs text-[var(--muted-foreground)]"
                    >
                      {formatDateTime(c.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {codesQuery.isError ? <div role="alert" className="ops-state">
              {en ? 'Could not load codes.' : '兑换码加载失败。'}
              <button onClick={() => void codesQuery.refetch()}>{t('重试')}</button>
            </div> : !codesQuery.data?.data.length && <div className="ops-state" role="status">
              {codesQuery.isPending ? t('正在加载…') : en ? 'No codes yet.' : '暂无兑换码。'}
            </div>}
          </Panel>
        </div>
      ) : null}

      <GlassDialog open={Boolean(creditTarget)} onOpenChange={(o) => !o && setCreditTarget(null)}>
        <GlassDialogContent tint={0.86} blur={16}>
          <GlassDialogTitle>{t("调整用户额度 ·")} {creditTarget?.username}</GlassDialogTitle>
          <GlassDialogDescription>{t("正数代表充值增加，负数代表扣减。")}</GlassDialogDescription>
          <DialogFields>
            <PlatformInput
              size="lg"
              className="w-full"
              type="number"
              placeholder={t("调额数值 (USD)")}
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
            />
            <PlatformInput
              size="lg"
              className="w-full"
              placeholder={t("账本备注")}
              value={creditNote}
              onChange={(e) => setCreditNote(e.target.value)}
            />
            <div className="pt-1">
              <GlassSlideToConfirm
                size="md"
                disabled={!Number(creditAmount)}
                fillClassName="bg-[#3291FF] text-white"
                pendingLabel={t("入账中...")}
                successLabel={t("已完成")}
                onConfirm={handleAdjustCredit}
              >
                {t("滑动确认调额 {0}{1} USD", Number(creditAmount) >= 0 ? '+' : '', creditAmount || 0)}
              </GlassSlideToConfirm>
            </div>
          </DialogFields>
          <GlassDialogFooter>
            <DialogAction variant="quiet">{t("取消")}</DialogAction>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
