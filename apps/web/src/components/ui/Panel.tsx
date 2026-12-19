import { t } from '@/lib/locale';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { GlassButton } from '@/components/liquid-glass';

const rivetPos: Record<'tl' | 'tr' | 'bl' | 'br', CSSProperties> = {
  tl: { left: -0.5, top: -0.5, translate: '-50% -50%' },
  tr: { right: -0.5, top: -0.5, translate: '50% -50%' },
  bl: { left: -0.5, bottom: -0.5, translate: '-50% 50%' },
  br: { right: -0.5, bottom: -0.5, translate: '50% 50%' },
};

export function DialogFields({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fields = ref.current!;
    // Glass paints outside the controls. Measure layout boxes, not canvas scroll bounds.
    const measure = () => {
      const last = fields.lastElementChild as HTMLElement | null;
      const height = last ? last.offsetTop + last.offsetHeight : 0;
      fields.toggleAttribute('data-scroll', height > fields.clientHeight + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(fields);
    for (const child of fields.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [children]);
  return <div ref={ref} className={`dialog-fields ${className}`}>{children}</div>;
}

export function Rivets({ at = ['tl', 'tr'] }: { at?: Array<'tl' | 'tr' | 'bl' | 'br'> }) {
  return (
    <>
      {at.map((corner) => (
        <i key={corner} aria-hidden="true" className="hfi-rivet" style={rivetPos[corner]} />
      ))}
    </>
  );
}

export function Panel({
  children,
  className = '',
  skipGlass = false,
  rivets,
}: {
  children: ReactNode;
  className?: string;
  skipGlass?: boolean;
  rivets?: Array<'tl' | 'tr' | 'bl' | 'br'>;
}) {
  return (
    <div
      data-glass-skip={skipGlass ? '' : undefined}
      className={`relative isolate min-w-0 rounded-2xl border border-border bg-surface ${className}`}
    >
      {rivets ? <Rivets at={rivets} /> : null}
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  meta,
  subtitle,
  actions,
}: {
  title: string;
  meta?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[20px] leading-tight font-semibold text-[var(--foreground)] sm:text-[22px]">
            {title}
          </h1>
          {meta}
        </div>
        {subtitle ? (
          <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export type ToneKind = 'ok' | 'warn' | 'err' | 'info' | 'neutral';

const TONE_CLASSES: Record<ToneKind, { bg: string; text: string; dot: string }> = {
  ok: {
    bg: 'bg-[var(--status-ok-bg)]',
    text: 'text-[var(--status-ok)]',
    dot: 'bg-[var(--status-ok)]',
  },
  warn: {
    bg: 'bg-[var(--status-warn-bg)]',
    text: 'text-[var(--status-warn)]',
    dot: 'bg-[var(--status-warn)]',
  },
  err: {
    bg: 'bg-[var(--status-err-bg)]',
    text: 'text-[var(--status-err)]',
    dot: 'bg-[var(--status-err)]',
  },
  info: {
    bg: 'bg-[var(--status-info-bg)]',
    text: 'text-[var(--status-info)]',
    dot: 'bg-[var(--status-info)]',
  },
  neutral: {
    bg: 'bg-[var(--muted)]',
    text: 'text-[var(--muted-foreground)]',
    dot: 'bg-[var(--muted-foreground)]',
  },
};

export function StatusPill({
  label,
  tone = 'neutral',
  dot = true,
}: {
  label: string;
  tone?: ToneKind;
  dot?: boolean;
}) {
  const s = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] leading-4 font-medium ${s.bg} ${s.text}`}
    >
      {dot ? <span className={`size-1.5 shrink-0 rounded-full ${s.dot}`} /> : null}
      {label}
    </span>
  );
}

const PROTOCOL_LABELS: Record<string, { short: string; path: string }> = {
  anthropic_messages: { short: 'Messages', path: '/v1/messages' },
  openai_responses: { short: 'Responses', path: '/v1/responses' },
  openai_chat: { short: 'Chat', path: '/v1/chat' },
  playground: { short: 'Console', path: 'Playground' },
};

export function ProtocolBadge({ protocol }: { protocol: string }) {
  const meta = PROTOCOL_LABELS[protocol] ?? { short: protocol, path: protocol };
  return (
    <span
      title={meta.path}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--muted-foreground)]"
    >
      <span className="font-medium text-[var(--foreground)]">{meta.short}</span>
    </span>
  );
}

/**
 * Discrete concurrency slot meter (ideal for AWS Quick maxConcurrency=2 visual inspection).
 */
export function SlotMeter({
  inflight,
  maxConcurrency,
  cooling = false,
}: {
  inflight: number;
  maxConcurrency: number;
  cooling?: boolean;
}) {
  const visualMax = Math.min(Math.max(1, maxConcurrency), 8);
  const ratio = maxConcurrency > 0 ? Math.min(1, inflight / maxConcurrency) : 0;
  const activeCount = Math.round(ratio * visualMax);

  return (
    <div className="inline-flex items-center gap-1.5" title={t("并发 {0}/{1}", inflight, maxConcurrency)}>
      <div className="flex items-center gap-1">
        {Array.from({ length: visualMax }, (_, idx) => {
          const filled = idx < activeCount;
          return (
            <span
              key={idx}
              className={`h-2.5 w-1.5 rounded-[2px] transition-colors ${
                cooling
                  ? 'bg-[var(--status-warn)]/45'
                  : filled
                    ? 'bg-[var(--brand)]'
                    : 'bg-[var(--border-strong)]'
              }`}
            />
          );
        })}
      </div>
      <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
        {inflight}/{maxConcurrency}
      </span>
    </div>
  );
}

export function QuotaBar({
  used,
  limit,
}: {
  used: number;
  limit: number | null;
}) {
  if (limit === null || limit <= 0) {
    return (
      <div className="flex items-center gap-2">
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--muted)]">
          <div className="h-full w-1/5 rounded-full bg-[var(--foreground)]/25" />
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{t("不限额")}</span>
      </div>
    );
  }
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const tone =
    pct >= 90 ? 'bg-[var(--status-err)]' : pct >= 70 ? 'bg-[var(--status-warn)]' : 'bg-[var(--brand)]';

  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--muted)]">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${tone}`}
          style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
        />
      </div>
      <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">{pct}%</span>
    </div>
  );
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-black/35 transition-opacity duration-200"
        onClick={onClose}
        aria-hidden
      />
      <aside
        data-glass-skip=""
        className="relative z-10 flex h-full w-full max-w-[460px] flex-col border-l border-border bg-surface shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-mono text-sm font-semibold tracking-tight">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 truncate text-xs text-[var(--muted-foreground)] tabular-nums">
                {subtitle}
              </p>
            ) : null}
          </div>
          <GlassButton material="tinted" size="sm"
            type="button"
            onClick={onClose}
            aria-label={t("关闭详情")}
            className="bg-stage text-foreground"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} />
          </GlassButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-3">{children}</div>
      </aside>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] px-6 py-12 text-center">
      <div className="text-sm font-medium text-[var(--foreground)]">{title}</div>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--muted-foreground)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
