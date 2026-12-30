import crypto from 'node:crypto';
import { getPostgresDb } from './index.js';
import { encryptBytes, decryptBytes } from '../security/crypto.js';

const marker = Buffer.from('HFR1');
export function decodeAttachment(data: Buffer, id: string) {
  if (!data.subarray(0,4).equals(marker)) return decryptBytes(data, 'note:' + id);
  // HFR1 | wrapped 32-byte key (29 bytes overhead) | nonce | encrypted data | tag
  const key = decryptBytes(data.subarray(4,65), 'relay:' + id);
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(65,77));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([cipher.update(data.subarray(77,-16)), cipher.final()]);
}

export async function issueTicket(owner: string, size: number) {
  const origin = process.env.HFI_UPLOAD_ORIGIN;
  if (!origin || !/^https:\/\/[a-z0-9.-]+$/.test(origin)) return;
  const pool = getPostgresDb()!.$client;
  const id = crypto.randomUUID();
  const ticket = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(ticket).digest();
  const conn = await pool.connect();
  try {
    await conn.query('BEGIN');
    await conn.query('SELECT pg_advisory_xact_lock(17940132)');
    await conn.query('DELETE FROM hfi_upload_inbox WHERE expires <= now()');
    const result = await conn.query(`INSERT INTO hfi_upload_inbox(id,owner_id,size,ticket_hash)
      SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM hfi_upload_inbox WHERE owner_id=$2)<4
        AND (SELECT count(*) FROM hfi_upload_inbox)<80`,[id,owner,size,hash]);
    await conn.query('COMMIT');
    if (result.rowCount) return {id, ticket, url:origin+'/v1/blob'};
  } catch (error) {
    await conn.query('ROLLBACK');
    throw error;
  } finally { conn.release(); }
}

export async function acceptAttachment(owner:string, id:string, size:number, key:string, digest:string) {
  const wrapped = Buffer.concat([marker, encryptBytes(Buffer.from(key,'hex'), 'relay:' + id)]);
  const result = await getPostgresDb()!.$client.query(`WITH claimed AS (
    DELETE FROM hfi_upload_inbox WHERE id=$1 AND owner_id=$2 AND size=$3
    AND expires>now() AND sha256(payload)=$4 RETURNING id,payload
  ) INSERT INTO hfi_note_files(note_id,payload) SELECT id,$5::bytea || payload FROM claimed`,
  [id,owner,size,Buffer.from(digest,'hex'),wrapped]);
  if (result.rowCount && process.env.HFI_CACHE_SECRET) {
    if (recent.size >= 1000) recent.delete(recent.keys().next().value!);
    recent.set(id,{digest,wrapped,until:Date.now()+23*3600000});
  }
  return result.rowCount === 1;
}

const recent=new Map<string,{digest:string;wrapped:Buffer;until:number}>();
export async function delivery(id:string,size:number,cache:boolean){
  if(!process.env.HFI_CACHE_SECRET || size<1048576) return;
  const pool=getPostgresDb()?.$client;
  if(!pool)return;
  const entry=cache && recent.get(id);
  const hit=entry && entry.until>Date.now() ? entry : null;
  const slice=async (start:number,n:number):Promise<Buffer>=>{
    const r=await pool.query('SELECT substring(payload from $2::int for $3::int) AS b FROM hfi_note_files WHERE note_id=$1',[id,start+1,n]);
    const b=r.rows[0]?.b;
    if(!b || b.length!==n) throw Error('Incomplete file');
    return b;
  };
  const first=hit ? hit.wrapped : await slice(0,262144);
  if(!first.subarray(0,4).equals(marker))return;
  const key=decryptBytes(first.subarray(4,65),'relay:'+id);
  if(hit){
    const code=hit.digest+'.'+(Math.floor(Date.now()/1000)+90);
    const sig=crypto.createHmac('sha256',process.env.HFI_CACHE_SECRET).update(code).digest('hex');
    return {type:'application/x-hfi-cache',body:JSON.stringify({ticket:code+'.'+sig,key:key.toString('hex')})};
  }
  let pos=first.length;
  const body=new ReadableStream<Uint8Array>({
    start(controller){controller.enqueue(Buffer.concat([key,first.subarray(65)]))},
    async pull(controller){
      const block=await slice(pos,Math.min(1048576,size+93-pos));
      controller.enqueue(block);
      pos+=block.length;
      if(pos===size+93)controller.close();
    }
  });
  return {type:'application/x-hfi-stream',body};
}
