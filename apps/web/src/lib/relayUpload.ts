import { apiRequest } from './api.ts';

type Ticket = {url: string; id: string; ticket: string};
const hex = (bytes:Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
let retryAfter = 0;

export async function relayUpload(file:File, account?:string) {
  if (!account || file.size < 1024 * 1024 || file.size > 50 * 1024 * 1024 ||
      !globalThis.crypto?.subtle || Date.now() < retryAfter) return;
  try {
    const {data} = await apiRequest<Ticket | null>('/api/v1/notes/ticket', {
      method:'POST', body:JSON.stringify({size:file.size}), signal:AbortSignal.timeout(6000),
    });
    if (!data) return;
    const {url,id,ticket} = data;
    const key = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aes = await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
    const encrypted = await crypto.subtle.encrypt({
      name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id),
    },aes,await file.arrayBuffer());
    const payload = new Uint8Array(iv.length+encrypted.byteLength);
    payload.set(iv);
    payload.set(new Uint8Array(encrypted),iv.length);
    const digest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256',payload)));
    const response = await fetch(url, {method:'PUT',body:payload,credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',headers:{'X-Upload-Ticket':ticket},signal:AbortSignal.timeout(120000)});
    if (response.status !== 204) throw new Error('Upload unavailable');
    return {id,key:hex(key),digest};
  } catch {
    retryAfter = Date.now()+60000;
    return;
  }
}
