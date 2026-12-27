import { apiOrigin } from './apiOrigin.ts';
import type { ApiSuccess } from '@hfi/shared';

const ACCESS_TOKEN_KEY = 'hfi_access_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

// Another tab can switch accounts while local chat data is still mounted.
// The server remains responsible for verifying the signature and expiry.
function tokenAccount(token: string | null): string | undefined {
  if (!token) return;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), ch => ch.charCodeAt(0));
    const { sub } = JSON.parse(new TextDecoder().decode(bytes));
    return typeof sub === 'string' && sub ? sub : undefined;
  } catch { return undefined; }
}

export function tokenMatchesAccount(token: string | null, userId?: string) {
  return !!userId && tokenAccount(token) === userId;
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(ACCESS_TOKEN_KEY, token);
    else localStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function currentLanguage(): string {
  try {
    return localStorage.getItem('hfi-language') === 'en' ? 'en' : 'zh-CN';
  } catch {
    return 'zh-CN';
  }
}

const refreshes = new Map<string, Promise<void>>();

// Refresh tokens rotate on every call, so concurrent 401s must share one refresh request.
async function refreshToken(original: string, account: string) {
  try {
    const res = await fetch(apiOrigin + '/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      if (res.status === 401 && getStoredToken() === original) setStoredToken(null);
      return;
    }
    const json = (await res.json()) as ApiSuccess<{ accessToken: string }>;
    const next = json.ok && json.data?.accessToken;
    // A later login or logout takes precedence over an outstanding refresh.
    if (next && tokenMatchesAccount(next, account) && getStoredToken() === original) {
      setStoredToken(next);
    }
  } catch {
    // A network failure doesn't invalidate the session.
  }
}

export async function authenticatedFetch(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true,
  expectedAccount?: string,
): Promise<Response> {
  const token = getStoredToken();
  const account = tokenAccount(token);
  if (expectedAccount && account !== expectedAccount) return new Response(null, { status: 401 });
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', currentLanguage());
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  else headers.delete('Authorization');

  const res = await fetch(apiOrigin + path, { ...options, headers, credentials: 'include' });
  if (res.status !== 401 || !retryOnAuth || !token || !account ||
      path.includes('/auth/login') || path.includes('/auth/refresh')) return res;

  // A delayed 401 may arrive after another request already rotated the token.
  if (getStoredToken() === token) {
    let pending = refreshes.get(token);
    if (!pending) {
      pending = refreshToken(token, account).finally(() => refreshes.delete(token));
      refreshes.set(token, pending);
    }
    await pending;
  }
  const next = getStoredToken();
  if (next === token || !tokenMatchesAccount(next, account)) return res;
  headers.set('Authorization', `Bearer ${next}`);
  return fetch(apiOrigin + path, { ...options, headers, credentials: 'include' });
}
