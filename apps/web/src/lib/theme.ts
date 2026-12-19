import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'hfi-theme';
const BAR_COLOR: Record<Theme, string> = {
  light: '#fbfbfc',
  dark: '#202124',
};

const TURN = {
  look: 'band' as const,
  gather: 150,
  hold: 1,
  strike: 1,
  snap: 160,
  release: 100,
  run: 560,
  tight: 28,
  curve: 0.12,
  alpha: 1.1,
  brightness: 1.15,
  dim: 1.15,
  swell: 0.15,
  tones: 0,
  soft: 1.2,
  dusk: 0.09,
};

const PALETTE = {
  dark: {
    a: [0.6845, 0.4668, 0.5485] as [number, number, number],
    b: [0.3523, 0.3275, 0.4449] as [number, number, number],
    c: [0.5, 0.5, 0.5] as [number, number, number],
    d: [0.8777, 0.2144, 0.525] as [number, number, number],
  },
  light: {
    a: [0.2145, 0.5587, 0.8347] as [number, number, number],
    b: [0.258, 0.2285, 0.173] as [number, number, number],
    c: [0.5, 0.5, 0.5] as [number, number, number],
    d: [0.3511, 0.9302, 0.6401] as [number, number, number],
  },
};

const listeners = new Set<() => void>();
let fadeTimer: number | undefined;

function readTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function setTheme(next: Theme) {
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.style.colorScheme = next;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.setAttribute('content', BAR_COLOR[next]);
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore storage errors
  }
  listeners.forEach((cb) => cb());
}

export function turnTheme(next: Theme, control?: Element | null) {
  if (next === readTheme()) return;
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.clearTimeout(fadeTimer);
  root.toggleAttribute('data-theme-fade', !control && !reducedMotion);
  if (!control || reducedMotion) {
    if (!reducedMotion) {
      // Leave CSS in charge of reversing an in-flight transition on rapid clicks.
      fadeTimer = window.setTimeout(() => root.removeAttribute('data-theme-fade'), 200);
    }
    setTheme(next);
    return;
  }
  import('@/components/liquid-glass/glass-sweep')
    .then(({ sweepFrom, sweepPage }) => {
      const { at, keep, above } = sweepFrom(control, 'center');
      const played = sweepPage({
        at,
        keep,
        above,
        from: 'top',
        colors: null,
        tune: { ...TURN, palette: PALETTE[next] },
        work: Promise.resolve(),
        change: () => setTheme(next),
      });
      if (!played) setTheme(next);
    })
    .catch(() => setTheme(next));
}

export function useTheme(): [Theme, (next: Theme) => void] {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readTheme,
    () => 'light' as Theme,
  );
  return [theme, setTheme];
}
