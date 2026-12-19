import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight02Icon, Cancel01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { PageHeader, ProtocolBadge } from '@/components/ui/Panel';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { formatBucket, formatDateTime, formatRelativeUntil } from '@/lib/format';
import { t, useLanguage } from '@/lib/locale';
import { navigate, type RoutePath } from '@/lib/router';
import './dashboard.css';

interface RecentLogRow {
  id: number;
  traceId: string;
  ingressProtocol: string;
  publicModelId: string;
  upstreamModelId: string | null;
  resolvedModelId: string | null;
  providerName: string | null;
  accountLabel: string | null;
  httpStatus: number;
  ttftMs: number | null;
  durationMs: number;
  retryCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

interface ServiceStatus {
  activeProviders: number;
  healthyAccounts: number;
  totalSlots: number;
  inflightSlots: number;
  accounts: Array<{
    id: string;
    label: string;
    providerName: string;
    healthStatus: string;
    inflight: number;
    maxConcurrency: number;
    cooldownUntil: string | null;
  }>;
}

type Usage = { requests: number; tokens: number; costUsd: number };
type Metric = keyof Usage;

interface OverviewResponse {
  partial: boolean;
  kpis: {
    totalRequests: number;
    successRate: number;
    avgTtftMs: number;
    ttftSamples?: number;
    totalTokens: number;
    totalCostUsd: number;
  };
  trendSeries: (Usage & { bucket: string })[];
  modelBreakdown: (Usage & { model: string })[];
  upstreamSummary: ServiceStatus | null;
  recentLogs: RecentLogRow[];
}

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });
const ms = (value: number | null) => value == null ? '—' : `${number.format(value)} ms`;
const failed = (log: RecentLogRow) => log.httpStatus < 200 || log.httpStatus >= 300;

function Shortcut({ to, label }: { to: RoutePath; label: string }) {
  return (
    <a className="ov-link" href={to} onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(to);
    }}>
      {label}<HugeiconsIcon icon={ArrowRight02Icon} size={14} />
    </a>
  );
}

function ServiceHealth({ status }: { status: ServiceStatus }) {
  const en = useLanguage() === 'en';
  const { accounts, healthyAccounts, activeProviders, inflightSlots, totalSlots } = status;
  const issues = accounts.filter(a => !['healthy', 'disabled'].includes(a.healthStatus)).length;
  const available = activeProviders > 0 && healthyAccounts > 0;
  const summary = !activeProviders ? (en ? 'No active providers' : '无已启用服务商')
    : !healthyAccounts ? (en ? 'No healthy accounts' : '暂无正常账号')
    : issues ? (en ? `${issues} account${issues === 1 ? '' : 's'} affected` : `${issues} 个账号异常`)
    : (en ? 'Accounts healthy' : '账号状态正常');
  return (
    <div className="ov-health">
      <div className="ov-inline">
        <a className="ov-state" href="#ov-accounts" data-tone={!available ? 'err' : issues ? 'warn' : 'ok'}>{summary}</a>
        <span>{en ? 'Active providers' : '已启用服务商'} <b>{activeProviders}</b></span>
        <span>{en ? 'Healthy accounts' : '正常账号'} <b>{healthyAccounts}/{accounts.length}</b></span>
        <span>{en ? 'In flight' : '当前并发'} <b>{inflightSlots}</b></span>
        <span>{en ? 'Healthy capacity' : '正常账号容量'} <b>{totalSlots}</b></span>
      </div>
      <Shortcut to="/routing/rules" label={t('路由规则')} />
    </div>
  );
}

function Accounts({ status }: { status: ServiceStatus }) {
  const en = useLanguage() === 'en';
  const states: Record<string, { label: string; rank: number; tone: string }> = {
    exhausted: { label: en ? 'Exhausted' : '额度耗尽', rank: 0, tone: 'err' },
    cooldown: { label: t('冷却中'), rank: 1, tone: 'warn' },
    healthy: { label: en ? 'Healthy' : '正常', rank: 2, tone: 'ok' },
    disabled: { label: en ? 'Disabled' : '已停用', rank: 3, tone: 'muted' },
  };
  const accounts = [...status.accounts].sort((a, b) =>
    (states[a.healthStatus]?.rank ?? 0) - (states[b.healthStatus]?.rank ?? 0));
  return (
    <section id="ov-accounts" tabIndex={-1}>
      <div className="ov-heading">
        <h2>{en ? 'Live accounts' : '账号实时状态'}</h2>
        <Shortcut to="/providers" label={t('管理服务商')} />
      </div>
      {accounts.length ? (
        <div className="ov-account-list">
          <div className="ov-account ov-columns">
            <span>{en ? 'Account / Provider' : '账号 / 服务商'}</span>
            <span>{t('状态')}</span><span>{en ? 'Slots' : '并发'}</span>
          </div>
          {accounts.map(account => {
            const state = states[account.healthStatus];
            return (
              <div className="ov-account" key={account.id}>
                <div>
                  <div className="ov-cut" title={account.label}>{account.label}</div>
                  <div className="ov-cut ov-meta" title={account.providerName}>{account.providerName}</div>
                </div>
                <div className="ov-state" data-tone={state?.tone}>
                  {state?.label ?? (en ? 'Unknown' : '未知')}
                  {account.healthStatus === 'cooldown' && account.cooldownUntil && (
                    <span>{formatRelativeUntil(account.cooldownUntil)}</span>
                  )}
                </div>
                <span>{account.inflight} / {account.maxConcurrency}</span>
              </div>
            );
          })}
        </div>
      ) : <p className="ov-empty">{en ? 'No accounts configured' : '尚未添加账号'}</p>}
    </section>
  );
}

function Metrics({ kpis }: { kpis: OverviewResponse['kpis'] }) {
  const en = useLanguage() === 'en';
  const { totalRequests, totalTokens, successRate, avgTtftMs, ttftSamples, totalCostUsd } = kpis;
  const figures = [
    [t('请求数'), number.format(totalRequests), compact.format(totalRequests)],
    [en ? 'Success rate' : '成功率', totalRequests ? `${successRate}%` : '—'],
    [en ? 'Avg. TTFT' : '平均首字延迟', totalRequests && (ttftSamples ?? avgTtftMs) ? ms(avgTtftMs) : '—'],
    [en ? 'Total tokens' : 'Token 总量', number.format(totalTokens), compact.format(totalTokens)],
    [en ? 'Total cost' : '总费用', usd.format(totalCostUsd), `$${compact.format(totalCostUsd)}`],
  ];
  return (
    <dl className="ov-kpis">
      {figures.map(([label, exact, short]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd title={exact} aria-label={exact}>{exact.length > 9 && short ? short : exact}</dd>
        </div>
      ))}
    </dl>
  );
}

function bucketLabel(value: string) {
  const date = Date.parse(value);
  return Number.isFinite(date) ? clock.format(date).slice(0, 5) : formatBucket(value);
}

function UsageCharts({ overview, metric, setMetric }: {
  overview: OverviewResponse;
  metric: Metric;
  setMetric: (metric: Metric) => void;
}) {
  const en = useLanguage() === 'en';
  const labels = { requests: t('请求数'), tokens: 'Tokens', costUsd: t('费用') };
  const { totalRequests, totalTokens, totalCostUsd } = overview.kpis;
  const total = { requests: totalRequests, tokens: totalTokens, costUsd: totalCostUsd }[metric];
  const sorted = [...overview.modelBreakdown].sort((a, b) => b[metric] - a[metric]);
  const format = metric === 'costUsd' ? usd.format : number.format;
  const tick = { fontSize: 11, fill: 'var(--muted-foreground)' };
  const empty = en ? 'No data for this period' : '该时段暂无数据';
  return (
    <div className="ov-split ov-charts">
      <section>
        <div className="ov-heading">
          <h2>{en ? 'Usage trend' : '用量趋势'}</h2>
          <fieldset className="ov-toggle" aria-label={t('趋势指标切换')}>
            {(Object.keys(labels) as Metric[]).map(key => (
              <label key={key}>
                <input type="radio" name="ov-metric" checked={metric === key} onChange={() => setMetric(key)} />
                {labels[key]}
              </label>
            ))}
          </fieldset>
        </div>
        {totalRequests && overview.trendSeries.length ? (
          <div className="ov-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.trendSeries} margin={{ top: 9, right: 4, bottom: 0, left: 0 }} accessibilityLayer>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="bucket" tickFormatter={bucketLabel} tick={tick} tickLine={false} axisLine={false} tickMargin={10} minTickGap={22} />
                <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={metric === 'costUsd'}
                  width={metric === 'costUsd' ? 70 : 46} tickFormatter={value => metric === 'costUsd' ? usd.format(value) : compact.format(value)} />
                <Tooltip labelFormatter={bucketLabel} formatter={value => format(Number(value))}
                  contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 6 }} />
                <Area type="linear" dataKey={metric} name={labels[metric]} stroke="var(--ov-blue)" strokeWidth={2}
                  fill="var(--ov-blue)" fillOpacity={0.08} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="ov-empty">{empty}</p>}
      </section>
      <section>
        <div className="ov-heading">
          <h2>{en ? `${labels[metric]} by model` : `模型${labels[metric]}占比`}</h2>
          <Shortcut to="/routing" label={t('模型定价')} />
        </div>
        {total > 0 && sorted.length ? (
          <ol className="ov-shares">
            {sorted.map(item => {
              const pct = item[metric] / total * 100;
              const share = pct > 0 && pct < 0.1 ? '<0.1' : pct > 99.9 && pct < 100 ? '>99.9' : Number(pct.toFixed(1));
              return (
                <li key={item.model}>
                  <span className="ov-cut" title={item.model}>{item.model}</span>
                  <span>{format(item[metric])}</span>
                  <strong>{share}%</strong>
                  <div aria-hidden="true"><div style={{ width: `${Math.min(100, pct)}%` }} /></div>
                </li>
              );
            })}
          </ol>
        ) : <p className="ov-empty">{totalRequests && !total ? (en ? 'Total is zero' : '总量为零，暂无占比') : empty}</p>}
      </section>
    </div>
  );
}

function HttpStatus({ row }: { row: RecentLogRow }) {
  return <span className="ov-state" data-tone={row.httpStatus === 429 ? 'warn' : failed(row) ? 'err' : 'ok'}>{row.httpStatus}</span>;
}

function TraceDetails({ row, close }: { row: RecentLogRow; close: () => void }) {
  const en = useLanguage() === 'en';
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const fields = [
    ['Trace ID', row.traceId], [t('时间'), formatDateTime(row.createdAt)],
    [t('请求模型'), row.publicModelId], [en ? 'Resolved model' : '实际模型', row.resolvedModelId],
    [en ? 'Upstream model' : '上游模型', row.upstreamModelId],
    [t('上游提供商'), row.providerName], [t('命中槽位'), row.accountLabel],
    [en ? 'Retries' : '重试次数', row.retryCount], ['TTFT', ms(row.ttftMs)],
    [en ? 'Duration' : '总耗时', ms(row.durationMs)],
    [en ? 'Input tokens' : '输入 Token', number.format(row.inputTokens)],
    [en ? 'Output tokens' : '输出 Token', number.format(row.outputTokens)],
    [en ? 'Cache read' : '缓存读取', number.format(row.cacheReadTokens)],
    [en ? 'Cache write' : '缓存写入', row.cacheWriteTokens == null ? null : number.format(row.cacheWriteTokens)],
    [t('本次结算费用'), usd.format(row.costUsd)],
  ];
  return (
    <dialog className="ov-dialog" ref={ref} aria-labelledby="ov-trace" onCancel={close}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div>
        <div className="ov-heading">
          <h2 id="ov-trace">{en ? 'Request details' : '请求详情'}</h2>
          <button className="ov-icon" aria-label={en ? 'Close' : '关闭'} onClick={close}><HugeiconsIcon icon={Cancel01Icon} size={18} /></button>
        </div>
        <div className="ov-inline"><HttpStatus row={row} /><ProtocolBadge protocol={row.ingressProtocol} /></div>
        {(row.errorCode || row.errorMessage) && <div className="ov-notice" data-tone="err"><strong>{row.errorCode}</strong><p>{row.errorMessage}</p></div>}
        <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
      </div>
    </dialog>
  );
}

function RecentRequests({ logs }: { logs: RecentLogRow[] }) {
  const en = useLanguage() === 'en';
  const [selected, setSelected] = useState<RecentLogRow | null>(null);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const errors = logs.filter(failed);
  return (
    <section>
      <div className="ov-heading">
        <div className="ov-inline">
          <h2>{t('最近请求')}</h2>
          {(errorsOnly || errors.length > 0) && (
            <button className="ov-failures" aria-pressed={errorsOnly} onClick={() => setErrorsOnly(!errorsOnly)}>
              {en ? `Failed (${errors.length})` : `失败 (${errors.length})`}
            </button>
          )}
        </div>
        <Shortcut to="/admin-logs" label={t('查看全部日志')} />
      </div>
      {logs.length && (!errorsOnly || errors.length) ? (
        <table className="ov-requests" aria-label={t('最近请求')}>
          <thead className="ov-columns"><tr>
            <th>{t('请求模型')}</th><th>{t('状态')}</th><th>{en ? 'Duration' : '耗时'}</th><th>{t('费用')}</th><th>{t('时间')}</th>
          </tr></thead>
          <tbody>
            {(errorsOnly ? errors : logs).map(row => (
              <tr key={row.id} onClick={() => setSelected(row)}>
                <td>
                  <button className="ov-cut" title={row.traceId} aria-haspopup="dialog"
                    aria-label={`${row.publicModelId}, HTTP ${row.httpStatus}, ${row.traceId}`}
                    onClick={event => { event.stopPropagation(); setSelected(row); }}>
                    {row.publicModelId}
                  </button>
                </td>
                <td><HttpStatus row={row} /></td>
                <td>{ms(row.durationMs)}</td>
                <td>{usd.format(row.costUsd)}</td>
                <td><time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="ov-empty">{errorsOnly ? (en ? 'No recent failures' : '最近没有失败请求') : t('当前时间窗口暂无调用记录')}</p>}
      {selected && <TraceDetails row={selected} close={() => setSelected(null)} />}
    </section>
  );
}

export function DashboardPage({ showOps = true }: { showOps?: boolean }) {
  const en = useLanguage() === 'en';
  const { user } = useAuthStore();
  const [range, setRange] = useState('24h');
  const [metric, setMetric] = useState<Metric>('requests');
  const query = useQuery({
    queryKey: ['stats-overview', user?.id, showOps, range],
    queryFn: () => apiRequest<OverviewResponse>(`/api/v1/stats/overview?range=${range}${showOps ? '' : '&scope=mine'}`),
    refetchInterval: 15000,
    retry: 1,
  });
  const overview = query.data?.data;
  const refresh = en ? 'Refresh' : '刷新';
  return (
    <div className="ov-page">
      <PageHeader title={t('平台概览')} actions={
        <>
          {overview && <span className="ov-meta ov-updated">{en ? 'Updated' : '更新于'} {clock.format(query.dataUpdatedAt)}</span>}
          <button className="ov-icon" disabled={query.isFetching} onClick={() => query.refetch()} title={refresh} aria-label={refresh}>
            <HugeiconsIcon icon={RefreshIcon} size={16} className={query.isFetching ? 'motion-safe:animate-spin' : ''} />
          </button>
        </>
      } />
      {query.isError && (
        <div role="alert" className="ov-notice" data-tone="err">
          {overview ? (en ? 'Refresh failed. Showing the last update.' : '刷新失败，当前显示上次更新的数据。')
            : (en ? 'Unable to load overview.' : '概览加载失败。')}
          <button disabled={query.isFetching} onClick={() => query.refetch()}>{en ? 'Retry' : '重试'}</button>
        </div>
      )}
      {query.isPending && <div className="ov-health-placeholder" aria-hidden="true" />}
      {overview?.upstreamSummary && <ServiceHealth status={overview.upstreamSummary} />}
      <div className="ov-heading ov-period">
        <h2>{en ? 'Usage' : '用量统计'}</h2>
        <fieldset className="ov-toggle" aria-label={t('统计时间窗口')}>
          {['24h', '7d', '30d'].map(value => (
            <label key={value}>
              <input type="radio" name="ov-range" checked={range === value} onChange={() => setRange(value)} />
              {value}
            </label>
          ))}
        </fieldset>
      </div>
      {query.isPending && (
        <div className="ov-loading" role="status"><span>{en ? 'Loading overview…' : '正在加载概览…'}</span></div>
      )}
      {overview && (
        <>
          {overview.partial && <p className="ov-notice" data-tone="warn">
            {en ? 'Some logs have expired. Totals cover retained requests only.' : '部分日志已过期，统计仅包含保留的请求。'}
          </p>}
          <Metrics kpis={overview.kpis} />
          <UsageCharts overview={overview} metric={metric} setMetric={setMetric} />
          <div className="ov-split ov-lists">
            <RecentRequests logs={overview.recentLogs} />
            {overview.upstreamSummary && <Accounts status={overview.upstreamSummary} />}
          </div>
        </>
      )}
    </div>
  );
}
