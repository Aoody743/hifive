import { apiOrigin } from '../lib/apiOrigin.ts';
import { language, t } from '@/lib/locale';
import type { ApiErrorResponse, ApiSuccess } from '@hfi/shared';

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

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function tryRefreshToken(): Promise<string | null> {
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
}

export async function authenticatedFetch(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true,
): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', language);
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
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

export async function apiDownload(path: string, filename: string): Promise<void> {
  const response = await authenticatedFetch(path, { cache: 'no-store' });
  if (!response.ok || !/^attachment\b/i.test(response.headers.get('Content-Disposition') ?? '')) {
    throw new ApiClientError(t('请求失败 (HTTP {0})', response.status), 'download_failed', response.status);
  }
  const link = document.createElement('a');
  const url = URL.createObjectURL(await response.blob());
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true,
): Promise<ApiSuccess<T>> {
  const res = await authenticatedFetch(path, options, retryOnAuth);
  const json = (await res.json().catch(() => null)) as ApiSuccess<T> | ApiErrorResponse | null;
  if (!res.ok || !json || !json.ok) {
    const errObj = json && !json.ok ? json.error : undefined;
    throw new ApiClientError(
      errObj?.message || t("请求失败 (HTTP {0})", res.status),
      errObj?.code || 'hfi_http_error',
      res.status,
    );
  }

  return json;
}
