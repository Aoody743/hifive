import '@fontsource/nunito/latin-900.css';
import { DEFAULT_PLATFORM_NAME } from '@hfi/shared';

export function HfiLogo({
  size = 'md',
  variant = 'horizontal',
  tag,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'horizontal' | 'mark' | 'stacked';
  tag?: string;
  className?: string;
}) {
  const markSrc = '/hifive.svg';

  const markSizes = {
    sm: 'size-8',
    md: 'size-8',
    lg: 'size-9',
  };

  if (variant === 'mark') {
    return (
      <img
        src={markSrc}
        alt={DEFAULT_PLATFORM_NAME}
        className={`${markSizes[size]} shrink-0 select-none object-contain ${className}`}
        draggable={false}
      />
    );
  }

  const textSizes = {
    sm: 'text-[22px]',
    md: 'text-[22px]',
    lg: 'text-[26px]',
  };

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${variant === 'stacked' ? 'flex-col' : ''} ${className}`}>
      <img
        src={markSrc}
        alt=""
        aria-hidden="true"
        className={`${markSizes[size]} shrink-0 object-contain`}
        draggable={false}
      />
      <span className="inline-flex items-baseline gap-2">
        <span className={`${textSizes[size]} leading-none font-black text-[var(--foreground)]`} style={{ fontFamily: 'Nunito, sans-serif' }}>
          {DEFAULT_PLATFORM_NAME}
        </span>
        {tag ? (
          <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-[var(--muted-foreground)]">
            {tag}
          </span>
        ) : null}
      </span>
    </span>
  );
}
