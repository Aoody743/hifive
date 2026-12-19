import { language } from './locale';

export function formatUsd(value: number, digits = 4): string {
  return `$${Number(value || 0).toFixed(digits)}`;
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(language === 'en' ? 'en-GB' : 'zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeUntil(iso: string | null | undefined): string {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  return `${Math.ceil(diffSec / 60)}m`;
}
export function formatBucket(bucket: string) {
  return language === 'en' ? bucket.replace('小时前', 'h ago').replace('天前', 'd ago') : bucket;
}
