import { useEffect } from 'react';
import { usePreferences } from '@/lib/preferences';
import { HANDED_ON } from '@/components/liquid-glass/engine';

// A press belongs to the closest control, not to its card, popup or composer.
// Observe in capture so a control can keep its own drag, click and focus handling.
export function useGlassPress() {
  const { liquidGlass } = usePreferences();
  useEffect(() => {
    // Leave the kit's geometry and timing intact. With no press attribute the
    // existing flat-material CSS remains in effect, including while held.
    if (!liquidGlass) return;
    let active: HTMLElement | undefined;
    let source: number | string | undefined;
    const clear = () => {
      active?.removeAttribute('data-hfi-press');
      active = undefined;
      source = undefined;
    };
    const start = (target: EventTarget | null, id: number | string) => {
      clear();
      if (!(target instanceof Element) || target.closest(':disabled,[aria-disabled=true],[data-disabled]')) return;
      const control = target.closest('button,input,textarea,[role=radio],[role=switch],[role=slider],[data-slot=input-group]');
      const host = control?.closest<HTMLElement>('[data-glass-host],[role=switch]');
      if (!host || (host.matches('.chat-composer') && !control?.matches('textarea'))) return;
      active = host;
      source = id;
      host.setAttribute('data-hfi-press', '');
    };
    const down = (e: PointerEvent) => {
      // Popup triggers replay a synthetic pointerdown after release.
      if (e.button === 0 && e.isPrimary && !HANDED_ON.has(e)) start(e.target, e.pointerId);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === source) clear();
    };
    const keyDown = (e: KeyboardEvent) => {
      if (!e.repeat && (e.key === ' ' || e.key === 'Enter') &&
          e.target instanceof Element && e.target.matches('button,[role=radio],[role=switch],[role=slider]')) {
        start(e.target, e.key);
      }
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.key === source) clear();
    };
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    window.addEventListener('pointerdown', down, options);
    window.addEventListener('pointerup', up, options);
    window.addEventListener('pointercancel', up, options);
    window.addEventListener('lostpointercapture', up, options);
    window.addEventListener('keydown', keyDown, options);
    window.addEventListener('keyup', keyUp, options);
    window.addEventListener('blur', clear, { signal: controller.signal });
    document.addEventListener('visibilitychange', clear, options);
    return () => {
      controller.abort();
      clear();
    };
  }, [liquidGlass]);
}
