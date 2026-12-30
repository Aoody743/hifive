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
  const response = await attachmentResponse(path);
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

export async function attachmentResponse(path:string, options:RequestInit={}):Promise<Response>{
  const init={...options,cache:'no-store' as const};
  const id=path.match(/^\/api\/v1\/notes\/([a-f0-9-]+)\/file$/i)?.[1];
  if(!id || !globalThis.crypto?.subtle)return authenticatedFetch(path,init);
  for(const mode of ['auto','stream']){
    const res=await authenticatedFetch(path+'?delivery='+mode,init);
    const type=res.headers.get('Content-Type');
    if(!res.ok || !type?.startsWith('application/x-hfi-'))return res;
    try{
      let raw:Uint8Array<ArrayBuffer>, packet:Uint8Array<ArrayBuffer>;
      if(type==='application/x-hfi-cache'){
        const {ticket,key}=await res.json();
        raw=Uint8Array.from(key.match(/../g) as string[],x=>parseInt(x,16));
        const ctrl=new AbortController();
        const stop=()=>ctrl.abort();
        options.signal?.addEventListener('abort',stop);
        const timer=setTimeout(stop,4500);
        try{
          const cached=await fetch('https://hifive.743.world/v1/cache',{headers:{'X-Cache-Ticket':ticket},credentials:'omit',
            redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal,cache:'no-store'});
          clearTimeout(timer);
          if(!cached.ok)throw Error('miss');
          packet=new Uint8Array(await cached.arrayBuffer());
        }finally{clearTimeout(timer);options.signal?.removeEventListener('abort',stop)}
      }else{
        const stream=new Uint8Array(await res.arrayBuffer());
        raw=stream.subarray(0,32);
        packet=stream.subarray(32);
      }
      const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.subarray(0,12),additionalData:new TextEncoder().encode(id)},aes,packet.subarray(12));
      return new Response(plain,{headers:{'Content-Disposition':'attachment','Content-Type':'application/octet-stream','Cache-Control':'no-store'}});
    }catch(e){
      if(options.signal?.aborted || type!=='application/x-hfi-cache')throw e;
    }
  }
  throw Error('download failed');
}
