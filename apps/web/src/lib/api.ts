import { t } from '@/lib/locale';
import type { ApiErrorResponse, ApiSuccess } from '@hfi/shared';
import { authenticatedFetch } from './http.ts';

export {
  authenticatedFetch,
  getStoredToken,
  setStoredToken,
  tokenMatchesAccount,
} from './http.ts';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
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
