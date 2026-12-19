import { t } from '@/lib/locale';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft02Icon, ArrowRight02Icon } from '@hugeicons/core-free-icons';
import { GlassButton } from '@/components/liquid-glass';

export function PageControls({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1 && page === 1) return null;
  return (
    <nav aria-label={t("明细分页")} className="flex items-center justify-center gap-4 py-3">
      <GlassButton
        material="tinted"
        aria-label={t("上一页")}
        title={t("上一页")}
        className="w-10 !px-0 bg-stage text-foreground"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <HugeiconsIcon icon={ArrowLeft02Icon} />
      </GlassButton>
      <span aria-live="polite" className="text-sm tabular-nums">
        {page} / {Math.max(page, pages)}
      </span>
      <GlassButton
        material="tinted"
        aria-label={t("下一页")}
        title={t("下一页")}
        className="w-10 !px-0 bg-stage text-foreground"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        <HugeiconsIcon icon={ArrowRight02Icon} />
      </GlassButton>
    </nav>
  );
}
