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
  return result.rowCount === 1;
}
