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
export function tokenMatchesAccount(token: string | null, userId?: string) {
  if (!token || !userId) return false;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), ch => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)).sub === userId;
  } catch { return false; }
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

let refreshInFlight: Promise<string | null> | null = null;

// Refresh tokens rotate on every call, so concurrent 401s must share one refresh request.
export function tryRefreshToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(apiOrigin + '/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) return null;
        const json = (await res.json()) as ApiSuccess<{ accessToken: string }>;
        if (json.ok && json.data?.accessToken) {
          setStoredToken(json.data.accessToken);
          return json.data.accessToken;
        }
        return null;
      } catch {
        return null;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function authenticatedFetch(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true,
): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', currentLanguage());
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else {
    headers.delete('Authorization');
  }

  const res = await fetch(apiOrigin + path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOnAuth && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return authenticatedFetch(path, options, false);
    }
    setStoredToken(null);
  }
  return res;
}
