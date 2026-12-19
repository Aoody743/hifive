import { t, useLanguage } from '@/lib/locale';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassButton } from '@/components/liquid-glass';
import { PageControls } from '@/components/ui/PageControls';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { formatBucket, formatCompactNumber, formatDateTime, formatUsd } from '@/lib/format';

const pageSize = 5;
const periods = () => [
  { value: '24h', label: t("24 小时") },
  { value: '7d', label: t("7 天") },
  { value: '30d', label: t("30 天") },
] as const;

interface Usage {
  partial: boolean;
  kpis: { totalRequests: number; totalCostUsd: number; totalTokens: number };
  trendSeries: Array<{ bucket: string; requests: number; tokens: number }>;
  recentLogs: Array<{
    id: number;
    createdAt: string;
    ingressProtocol: string;
    httpStatus: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    costUsd: number;
  }>;
}

function money(value: number) {
  return formatUsd(value, 6).replace(/(\.\d{2}\d*?)0+$/, '$1');
}

export function UsagePage() {
  const en = useLanguage() === 'en';
  const { user } = useAuthStore();
  const [range, setRange] = useState<(ReturnType<typeof periods>)[number]['value']>('7d');
  const [metric, setMetric] = useState<'requests' | 'tokens'>('requests');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['stats-overview', user?.id, 'usage', range, page],
    queryFn: () =>
      apiRequest<Usage>(`/api/v1/stats/overview?scope=mine&range=${range}&page=${page}&pageSize=${pageSize}`),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[3] === range ? previous : undefined,
  });
  const data = query.data?.data;
  return (
    <div className="campus-page usage-page">
      <header className="campus-heading">
        <h1>{t('统计')}</h1>
        <div className="year-tabs">
          <PlatformTabs
            size="md"
            aria-label={t("统计时段")}
            options={periods()}
            value={range}
            onValueChange={(value) => {
              setRange(value);
              setPage(1);
            }}
          />
        </div>
      </header>
      {query.isError ? (
        <div role="alert" className="flex items-center gap-3">
          {t("无法读取使用记录")}
          <GlassButton
            material="tinted"
            className="bg-stage text-foreground"
            onClick={() => void query.refetch()}
          >
            {t("重试")}
          </GlassButton>
        </div>
      ) : !data ? (
        <p role="status">{t("正在读取记录…")}</p>
      ) : (
        <>
          {data.partial && (
            <p role="status" className="text-sm text-muted-foreground">
              {en ? 'Some earlier records have expired. Only retained activity is shown.' : '部分早期记录已过期，仅统计保留的记录。'}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-4 border-b border-border pt-2 pb-6 sm:grid-cols-3">
            {[
              [t("使用次数"), data.kpis.totalRequests.toLocaleString()],
              [t("Token 用量"), data.kpis.totalTokens.toLocaleString()],
              [en ? 'Estimated cost' : '估算成本', money(data.kpis.totalCostUsd)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="last:max-sm:col-span-2 last:max-sm:flex last:max-sm:items-baseline last:max-sm:gap-3"
              >
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 wrap-anywhere text-xl font-semibold tabular-nums sm:text-3xl">{value}</dd>
              </div>
            ))}
          </dl>
          {data.kpis.totalRequests === 0 ? (
            <p role="status" className="py-12 text-center text-muted-foreground">
              {t("这段时间还没有使用记录")}
            </p>
          ) : (
            <>
              <div className="mt-6 mb-5 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{t("使用趋势")}</h2>
                <PlatformTabs
                  aria-label={t("趋势指标")}
                  size="sm"
                  value={metric}
                  onValueChange={setMetric}
                  options={[
                    { value: 'requests', label: t('使用次数') },
                    { value: 'tokens', label: 'Token' },
                  ]}
                />
              </div>
              <div data-glass-skip="" className="h-52 min-w-0 sm:h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trendSeries.map(row=>({...row,bucket:formatBucket(row.bucket)}))}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                    <YAxis width={45} axisLine={false} tickLine={false} allowDecimals={false}
                      tickFormatter={formatCompactNumber} tick={{fontSize: 11, fill: 'var(--muted-foreground)'}} />
                    <XAxis
                      dataKey="bucket"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={14}
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--muted)' }}
                      contentStyle={{
                        background: 'var(--background)',
                        borderColor: 'var(--border)',
                        fontSize: 13,
                      }}
                      formatter={value => Number(value).toLocaleString()}
                    />
                    <Bar
                      dataKey={metric}
                      name={metric === 'requests' ? t('使用次数') : 'Token'}
                      fill={metric === 'requests' ? 'var(--accent)' : 'var(--status-ok)'}
                      maxBarSize={52}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <h2 className="mt-7 border-b border-border pb-3 text-lg font-semibold">{t("使用明细")}</h2>
              <ul className="divide-y divide-border" aria-busy={query.isFetching}>
                {data.recentLogs.map((item) => (
                  <li
                    key={item.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-3 text-sm tabular-nums sm:grid-cols-[1.3fr_1fr_1fr_0.7fr]"
                  >
                    <div className="flex flex-wrap gap-x-2">
                      {item.ingressProtocol === 'playground' ? t("网页对话") : t("其他应用")}
                      {item.httpStatus >= 400 && (
                        <span className="text-[var(--status-err)]">{t("未完成")}</span>
                      )}
                    </div>
                    <time dateTime={item.createdAt} className="text-xs text-muted-foreground max-sm:row-start-2 sm:text-sm">
                      {formatDateTime(item.createdAt)}
                    </time>
                    <span className="text-right text-xs text-muted-foreground max-sm:row-start-2 sm:text-sm">
                        {(
                          item.inputTokens +
                          item.outputTokens +
                          item.cacheReadTokens +
                          item.cacheWriteTokens
                        ).toLocaleString()}{' '}
                        Token
                    </span>
                    <span className="text-right">{money(item.costUsd)}</span>
                  </li>
                ))}
              </ul>
              <PageControls
                page={query.data?.meta?.page ?? page}
                pages={Math.ceil(data.kpis.totalRequests / pageSize)}
                onChange={setPage}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
