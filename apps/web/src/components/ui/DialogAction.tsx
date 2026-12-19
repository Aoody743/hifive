import { GlassLayer } from '@/components/liquid-glass';
import { GlassDialogClose, type GlassDialogCloseProps } from '@/components/liquid-glass/glass-dialog';

export function DialogAction({ children, variant = 'quiet', className = '', ...props }: GlassDialogCloseProps) {
  return (
    <GlassDialogClose {...props} variant={variant} data-glass-host="" data-tone={variant}
      className={`dialog-action ${className}`}>
      {state => <>
        <GlassLayer material="tinted" pull={false} />
        {typeof children === 'function' ? children(state) : children}
      </>}
    </GlassDialogClose>
  );
}
