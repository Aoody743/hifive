import { t, useLanguage } from '@/lib/locale';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { CopyIcon, RefreshIcon, Search01Icon } from '@hugeicons/core-free-icons';
import { GlassButton } from '@/components/liquid-glass';
import { PageControls } from '@/components/ui/PageControls';
import { toast } from '@/components/liquid-glass/glass-toast';
import {
  PageHeader,
  Panel,
  ProtocolBadge,
  SlideOverDrawer,
  StatusPill,
} from '@/components/ui/Panel';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { navigate } from '@/lib/router';
import { formatDateTime, formatUsd } from '@/lib/format';
import './admin-lists.css';

interface RequestLogItem {
  id: number;
  traceId: string;
  keyPrefix: string;
  providerName: string | null;
  accountLabel: string | null;
  ingressProtocol: string;
  publicModelId: string;
  upstreamModelId: string | null;
  resolvedModelId: string | null;
  isStream: boolean;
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
  clientIp: string;
  createdAt: string;
}

export function LogsPage({ showOps = false }: { showOps?: boolean }) {
  const en = useLanguage() === 'en';
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const table = useRef<HTMLDivElement>(null);
  const lastTrace = useRef<HTMLButtonElement | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [modelFilter, setModelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<RequestLogItem | null>(null);

  useEffect(() => {
    if (selected) detail.current?.focus({ preventScroll: true });
  }, [selected]);

  useEffect(() => {
    if (term === search.trim()) return;
    const timer = window.setTimeout(() => { setPage(1); setTerm(search.trim()); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, term]);

  const models = useQuery({
    queryKey: [showOps ? 'admin-models' : 'models-catalog'],
    queryFn: () => apiRequest<{ publicModelId: string }[]>(showOps ? '/api/v1/admin/models' : '/api/v1/models/catalog'),
  });
  const logsQuery = useQuery({
    queryKey: ['request-logs', user?.id, showOps, term, modelFilter, statusFilter, page],
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (!showOps) qs.set('scope', 'mine');
      if (term) qs.set('q', term);
      if (modelFilter !== 'all') qs.set('model', modelFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      return apiRequest<RequestLogItem[]>(`/api/v1/logs?${qs.toString()}`, {signal});
    },
  });

  const logs = logsQuery.data?.data ?? [];
  const pages = Math.max(1, Math.ceil((logsQuery.data?.meta?.total ?? 0) / pageSize));
  const modelIds = new Set(models.data?.data.map(m => m.publicModelId));
  for (const log of logs) modelIds.add(log.publicModelId);
  if (modelFilter !== 'all') modelIds.add(modelFilter);
  const filtered = !!term || modelFilter !== 'all' || statusFilter !== 'all';
  const clearFilters = () => {
    setSearch(''); setTerm(''); setPage(1); setModelFilter('all'); setStatusFilter('all');
  };
  useEffect(() => {
    if (logsQuery.data && page > pages) setPage(pages);
  }, [logsQuery.data, page, pages]);

  const totalTokensForSelected = selected
    ? Math.max(1, selected.inputTokens + selected.outputTokens + selected.cacheReadTokens)
    : 1;

  return (
    <div className="ops-list ops-log">
      <PageHeader title={showOps ? t("平台日志") : t("详细记录")} actions={showOps ? (
        <button type="button" className="ops-refresh" aria-label={t('刷新')} title={t('刷新')}
          disabled={logsQuery.isFetching} onClick={() => { void logsQuery.refetch(); void models.refetch(); }}>
          <HugeiconsIcon icon={RefreshIcon} size={17} className={logsQuery.isFetching ? 'motion-safe:animate-spin' : ''}/>
        </button>
      ) : (
        <GlassButton material="tinted" className="bg-stage text-foreground" onClick={() => navigate('/overview')}>{t("返回高级工具")}</GlassButton>
      )} />

      <div className="ops-filters">
        <label>
          <HugeiconsIcon icon={Search01Icon} size={17} aria-hidden />
          <input type="search" aria-label={t('搜索 Trace ID、模型或 Key 前缀...')} placeholder={t('搜索 Trace ID、模型或 Key 前缀...')}
            value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <select aria-label={t('模型筛选')} value={modelFilter} onChange={e => { setModelFilter(e.target.value); setPage(1); }}>
          <option value="all">{t('全部模型')}</option>
          {[...modelIds].sort().map(id => <option key={id} value={id}>{id}</option>)}
        </select>
        <select aria-label={t('状态筛选')} value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="all">{t('全部状态')}</option>
          <option value="2xx">{t('2xx 成功')}</option>
          <option value="4xx">{en ? '4xx Client errors' : '4xx 客户端错误'}</option>
          <option value="5xx">{en ? '5xx Server errors' : '5xx 服务端错误'}</option>
        </select>
      </div>
      {models.isError && !logsQuery.isError && <div className="ops-state" role="alert">
        {en ? 'Could not load the model list.' : '模型列表加载失败。'}
        <button onClick={() => void models.refetch()}>{t('重试')}</button>
      </div>}

      <Panel skipGlass className="overflow-hidden">
        <div ref={table} className="table-region" aria-busy={logsQuery.isFetching}>
          <table className="data-table w-full text-left text-[13px]">
            <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
              <tr>
                <th className="px-5 py-3 font-medium">Trace ID</th>
                <th className="px-4 py-3 font-medium">{t("入口协议")}</th>
                <th className="px-4 py-3 font-medium">{t("模型 / 上游命中")}</th>
                <th className="px-4 py-3 font-medium">{t("状态")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("Token (入/出/缓存)")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("TTFT / 总耗时")}</th>
                <th className="px-5 py-3 text-right font-medium">{t("费用")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {logs.map((row) => (
                <tr
                  key={row.id}
                  onClick={event => { lastTrace.current = event.currentTarget.querySelector('button'); setSelected(row); }}
                  className="cursor-pointer transition-colors hover:bg-[var(--muted)]/60"
                >
                  <td data-label="Trace ID" className="px-5 py-3 text-xs">
                    <button type="button" title={row.traceId} aria-haspopup="dialog" className="ops-trace">{row.traceId}</button>
                    <time className="block text-muted-foreground" dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                  </td>
                  <td data-label={t("入口协议")} className="px-4 py-3">
                    <ProtocolBadge protocol={row.ingressProtocol} />
                  </td>
                  <td data-label={t("模型 / 上游命中")} className="px-4 py-3">
                    <div className="font-mono text-xs font-medium">{row.publicModelId}</div>
                    {showOps ? (
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {row.providerName || '—'} · {row.resolvedModelId || row.upstreamModelId || '—'}
                      </div>
                    ) : null}
                  </td>
                  <td data-label={t("状态")} className="px-4 py-3">
                    <StatusPill
                      label={`${row.httpStatus}${row.retryCount > 0 ? ` · Failover ${row.retryCount}` : ''}`}
                      tone={row.httpStatus < 300 ? 'ok' : row.httpStatus === 429 ? 'warn' : 'err'}
                    />
                  </td>
                  <td data-label={t("Token (入/出/缓存)")} className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {row.inputTokens} / {row.outputTokens}
                    {row.cacheReadTokens > 0 ? (
                      <span className="ml-1 text-[var(--status-ok)]">({row.cacheReadTokens})</span>
                    ) : null}
                  </td>
                  <td data-label={t("TTFT / 总耗时")} className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {row.ttftMs !== null ? `${row.ttftMs}ms` : '—'} / {row.durationMs}ms
                  </td>
                  <td data-label={t("费用")} className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                    {formatUsd(row.costUsd, 5)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logsQuery.isError ? <div className="ops-state" role="alert">
          {en ? 'Could not load logs.' : '日志加载失败。'}
          <button onClick={() => void logsQuery.refetch()}>{t('重试')}</button>
        </div> : !logs.length && <div className="ops-state" role="status">
          {logsQuery.isPending ? t('正在加载…') : filtered ? <>
            {en ? 'No matching logs.' : '没有符合条件的日志。'}
            <button onClick={clearFilters}>{en ? 'Clear filters' : '清除筛选'}</button>
          </> : en ? 'No requests yet.' : '暂无请求记录。'}
        </div>}
      </Panel>
      <PageControls page={page} pages={pages} onChange={value => {
        setPage(value);
        table.current?.scrollIntoView({block: 'start'});
      }} />

      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => { setSelected(null); lastTrace.current?.focus({preventScroll: true}); }}
        title={`Trace · ${selected?.traceId ?? ''}`}
        subtitle={selected ? t("{0} · 来源 {1}", formatDateTime(selected.createdAt), selected.clientIp) : ''}
      >
        {selected ? (
          <div className="space-y-4 text-xs" tabIndex={-1} ref={detail}>
            <div className="flex items-center justify-between border-b border-border pb-4 wrap-anywhere">
              <div>
                <div className="text-[var(--muted-foreground)]">{t("Trace 标识符")}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold">{selected.traceId}</div>
              </div>
              <GlassButton
                size="sm"
                material="tinted"
                className="bg-[var(--stage)] text-[var(--foreground)]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(selected.traceId);
                    toast({ title: t("已复制 Trace ID") });
                  } catch {
                    toast({ title: en ? 'Could not copy Trace ID.' : '无法复制 Trace ID。' });
                  }
                }}
              >
                <HugeiconsIcon icon={CopyIcon} size={14} />
                {t("复制")}
              </GlassButton>
            </div>

            <div className="grid grid-cols-2 gap-3 border-b border-border pb-4 wrap-anywhere">
              <div>
                <div className="text-[var(--muted-foreground)]">API Key</div>
                <div className="mt-1 font-mono font-medium">{selected.keyPrefix}</div>
              </div>
              <div>
                <div className="text-[var(--muted-foreground)]">{t("传输模式")}</div>
                <div className="mt-1 font-medium">{selected.isStream ? 'SSE Streaming' : 'JSON Sync'}</div>
              </div>
              <div>
                <div className="text-[var(--muted-foreground)]">{t("命中 Provider")}</div>
                <div className="mt-1 font-medium">{selected.providerName || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--muted-foreground)]">{t("上游账号槽位")}</div>
                <div className="mt-1">{selected.accountLabel || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--muted-foreground)]">{t("对外请求模型")}</div>
                <div className="mt-1 font-mono font-medium">{selected.publicModelId}</div>
              </div>
              <div>
                <div className="text-[var(--muted-foreground)]">{t("上游实际模型")}</div>
                <div className="mt-1 font-mono text-[var(--brand)]">
                  {selected.resolvedModelId || selected.upstreamModelId || '—'}
                </div>
              </div>
            </div>

            {/* Latency waterfall */}
            <div className="border-b border-border pb-4 wrap-anywhere">
              <div className="mb-2 flex items-center justify-between font-medium">
                <span>{t("响应延迟分布")}</span>
                <span className="font-mono tabular-nums">{selected.durationMs} ms</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--muted)] flex">
                {selected.ttftMs ? (
                  <div
                    className="h-full bg-[var(--brand)]"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((selected.ttftMs / Math.max(1, selected.durationMs)) * 100)))}%`,
                    }}
                    title={`TTFT ${selected.ttftMs}ms`}
                  />
                ) : null}
                <div className="h-full flex-1 bg-[var(--status-ok)]/70" />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-[var(--muted-foreground)] tabular-nums">
                <span>{t("首字 TTFT：")}{selected.ttftMs !== null ? `${selected.ttftMs}ms` : '—'}</span>
                <span>{t("流式生成：")}{selected.ttftMs !== null ? `${Math.max(0, selected.durationMs - selected.ttftMs)}ms` : '—'}</span>
              </div>
            </div>

            {/* Token breakdown */}
            <div className="border-b border-border pb-4 wrap-anywhere">
              <div className="mb-2 flex items-center justify-between font-medium">
                <span>{t("Token 消耗占比")}</span>
                <span className="font-mono tabular-nums">{formatUsd(selected.costUsd, 6)}</span>
              </div>
              <div className="mb-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="bg-[var(--brand)]"
                  style={{ width: `${Math.round((selected.inputTokens / totalTokensForSelected) * 100)}%` }}
                />
                <div
                  className="bg-[var(--status-ok)]"
                  style={{ width: `${Math.round((selected.cacheReadTokens / totalTokensForSelected) * 100)}%` }}
                />
                <div
                  className="bg-[var(--status-warn)]"
                  style={{ width: `${Math.round((selected.outputTokens / totalTokensForSelected) * 100)}%` }}
                />
              </div>
              <div className="space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[var(--muted-foreground)]">{t("输入 Input")}</span>
                  <span className="font-mono">{selected.inputTokens.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--muted-foreground)]">{t("缓存命中 Cache Read")}</span>
                  <span className="font-mono text-[var(--status-ok)]">{selected.cacheReadTokens.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--muted-foreground)]">{t("输出 Output")}</span>
                  <span className="font-mono">{selected.outputTokens.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {selected.errorMessage ? (
              <div className="rounded-2xl border border-[var(--status-err)]/30 bg-[var(--status-err-bg)] p-4 text-[var(--status-err)]">
                <div className="font-mono font-semibold">{selected.errorCode}</div>
                <div className="mt-1 leading-relaxed">{selected.errorMessage}</div>
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
