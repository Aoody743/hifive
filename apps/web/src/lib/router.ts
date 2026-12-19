import { useSyncExternalStore } from 'react';

export type RoutePath =
  | '/'
  | '/chat'
  | '/usage'
  | '/notes'
  | '/admin'
  | '/members'
  | '/admin-logs'
  | '/overview'
  | '/advanced-logs'
  | '/keys'
  | '/providers'
  | '/routing'
  | '/routing/pricing'
  | '/routing/rules'
  | '/logs'
  | '/users'
  | '/playground'
  | '/settings'
  | '/preferences'
  | '/login';

export interface ActivityRoute {
  activityId: string;
  attemptId?: string;
}

const VALID_PATHS = new Set<string>([
  '/',
  '/chat',
  '/usage',
  '/notes',
  '/admin',
  '/members',
  '/admin-logs',
  '/overview',
  '/advanced-logs',
  '/keys',
  '/providers',
  '/routing',
  '/routing/pricing',
  '/routing/rules',
  '/logs',
  '/users',
  '/playground',
  '/settings',
  '/preferences',
  '/login',
]);

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((cb) => cb());
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    notify();
  });
}

export function navigate(to: RoutePath, query?: Record<string, string>) {
  const url = query ? `${to}?${new URLSearchParams(query)}` : to;
  if (window.location.pathname + window.location.search === url) return;
  const fromNotes = to === '/chat' && window.location.pathname === '/notes';
  const state = to === '/preferences' ? { fromWorkspace: true, fromCourseSettings: document.activeElement?.matches('.course-settings') }
    : fromNotes ? { notesSearch: window.location.search } : null;
  window.history.pushState(state, '', url);
  notify();
}

export function parseActivityRoute(pathname: string): ActivityRoute | null {
  const match = pathname.match(/^\/activities\/([^/]+)(?:\/attempts\/([^/]+))?\/?$/);
  if (!match) return null;
  try {
    return { activityId: decodeURIComponent(match[1]), ...(match[2] ? { attemptId: decodeURIComponent(match[2]) } : {}) };
  } catch { return null; }
}

export function activityReturnContext(): { path: RoutePath; query: string; chatId?: string } {
  const state = window.history.state;
  const target = typeof state?.activityReturnTo === 'string' ? state.activityReturnTo : '/';
  const [pathname, ...query] = target.split('?');
  const path = VALID_PATHS.has(pathname) && pathname !== '/login' ? pathname as RoutePath : '/';
  return { path, query: path === pathname && query.length ? `?${query.join('?')}` : '',
    ...(typeof state?.activityChatId === 'string' ? { chatId: state.activityChatId } : {}) };
}

export function navigateActivity(activityId: string, attemptId?: string, source?: { chatId?: string }) {
  const id = encodeURIComponent(activityId);
  const attempt = attemptId ? `/attempts/${encodeURIComponent(attemptId)}` : '';
  const url = `/activities/${id}${attempt}`;
  if (window.location.pathname === url) return;
  const inActivity = !!parseActivityRoute(window.location.pathname);
  const returnTo = VALID_PATHS.has(window.location.pathname) && window.location.pathname !== '/login'
    ? window.location.pathname + window.location.search : '/';
  const state = inActivity ? window.history.state : {
    activityReturnTo: returnTo, activityChatId: source?.chatId, activityEntry: true,
  };
  if (inActivity) window.history.replaceState(state, '', url);
  else window.history.pushState(state, '', url);
  notify();
}

export function returnFromActivity() {
  if (window.history.state?.activityEntry === true) window.history.back();
  else replaceRoute('/');
}

export function replaceRoute(to: RoutePath) {
  window.history.replaceState(null, '', to);
  notify();
}

export function useActivityRoute(): ActivityRoute | null {
  const pathname = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => window.location.pathname,
    () => '/',
  );
  return parseActivityRoute(pathname);
}

// The empty query is still a valid plaza visit, distinct from a direct chat link.
export function chatNotesSearch(): string | null {
  const search = window.history.state?.notesSearch;
  return window.location.pathname === '/chat' && typeof search === 'string' ? search : null;
}

export function useRoute(): RoutePath {
  const url = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => window.location.pathname + window.location.search,
    () => '/',
  );
  const path = url.split('?')[0];
  return (VALID_PATHS.has(path) ? path : '/') as RoutePath;
}
