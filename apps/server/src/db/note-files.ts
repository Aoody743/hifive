import { mkdir, open, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { createByteEncryptor, decryptBytes, encryptBytes } from '../security/crypto.js';
import { decodeAttachment } from './relay.js';
import { getPostgresDb } from './index.js';

// Attachments never enter the mutable console snapshot. Only server-issued note IDs address blobs.
const directory = join(env.HFI_DATA_DIR, 'note-files');
const postgres = env.NODE_ENV !== 'test' && env.STORAGE_DRIVER === 'postgres';
const magic = Buffer.from('HFI2');
const chunkSize = 1024 * 1024;
const maxUploadSize = 50 * 1024 * 1024;

export class AttachmentTooLarge extends Error {}

async function putPostgresFile(id: string, stream: Readable) {
  const db = getPostgresDb()!;
  const cipher = createByteEncryptor(`note:${id}`);
  const chunk = Buffer.allocUnsafe(chunkSize);
  let used = 0;
  let size = 0;
  let parts = 0;
  const pending: Promise<void>[] = [];
  let failure: Error | undefined;

  // Allow two writes to overlap network round trips. Don't hold a connection
  // or an open transaction while waiting for a slow client.
  try {
    // Let the multipart parser drain the request after a rejected upload.
    for await (const part of stream.iterator({ destroyOnReturn: false })) {
      if (failure) throw failure;
      const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part);
      size += bytes.length;
      if (size > maxUploadSize) throw new AttachmentTooLarge('Attachment exceeds 50 MiB');
      for (let offset = 0; offset < bytes.length;) {
        if (used === chunkSize) {
          if (pending.length === 2) await pending.shift();
          if (failure) throw failure;
          const payload = cipher.update(chunk);
          pending.push(db.execute(sql`INSERT INTO hfi_note_upload_parts (note_id, part, payload)
            VALUES (${id}, ${parts++}, ${payload})`).then(() => {}, error => {
            failure = error;
          }));
          used = 0;
        }
        const count = bytes.copy(chunk, used, offset);
        used += count;
        offset += count;
      }
    }
    await Promise.all(pending);
    if (failure) throw failure;
    if (!size) return 0;

    const last = cipher.update(chunk.subarray(0, used));
    const { header, tail } = cipher.finish();
    if (!parts) {
      const payload = Buffer.concat([header, last, tail]);
      await db.execute(sql`INSERT INTO hfi_note_files (note_id, payload) VALUES (${id}, ${payload})`);
    } else {
      // Keep the original authenticated envelope. Move all staged bytes atomically
      // and refuse to publish a partial file if staging was lost during a restart.
      const result = await db.execute(sql`WITH moved AS (
          DELETE FROM hfi_note_upload_parts WHERE note_id = ${id} RETURNING part, payload
        )
        INSERT INTO hfi_note_files (note_id, payload)
        SELECT ${id}, ${header}::bytea || string_agg(payload, ''::bytea ORDER BY part) || ${Buffer.concat([last, tail])}::bytea
        FROM moved HAVING count(*) = ${parts} AND sum(octet_length(payload)) = ${size - used}`);
      if (result.rowCount !== 1) throw new Error('Incomplete attachment');
    }
    return size;
  } catch (error) {
    await Promise.all(pending);
    if (parts) await db.execute(sql`DELETE FROM hfi_note_upload_parts WHERE note_id = ${id}`);
    throw error;
  }
}

export async function putNoteFile(id: string, stream: Readable) {
  if (postgres) return putPostgresFile(id, stream);
  let size = 0;
  async function* encrypted(source: AsyncIterable<Buffer>) {
    yield magic;
    const chunk = Buffer.allocUnsafe(chunkSize);
    let used = 0;
    function packet() {
      const payload = encryptBytes(chunk.subarray(0, used), `note:${id}:${size}`);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(payload.length);
      size += used;
      used = 0;
      return Buffer.concat([length, payload]);
    }
    for await (const bytes of source) {
      for (let offset = 0; offset < bytes.length;) {
        const count = bytes.copy(chunk, used, offset);
        used += count;
        offset += count;
        if (used === chunkSize) yield packet();
      }
    }
    if (used) yield packet();
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await pipeline(stream, encrypted, createWriteStream(join(directory, `${id}.enc`), { flags: 'wx', mode: 0o600, flush: true }));
  return size;
}

export async function readNoteFile(id: string, size: number) {
  const file = await open(join(directory, `${id}.enc`), 'r').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!file) {
    if (!postgres) return;
    const result = await getPostgresDb()!.execute(sql`SELECT payload FROM hfi_note_files WHERE note_id = ${id}`);
    const payload = result.rows[0]?.payload as Buffer | undefined;
    return payload && new Uint8Array(decodeAttachment(payload, id));
  }
  let position = 0;
  async function exact(length: number) {
    const bytes = Buffer.allocUnsafe(length);
    for (let offset = 0; offset < length;) {
      const { bytesRead } = await file!.read(bytes, offset, length - offset, position);
      if (!bytesRead) throw new Error('Incomplete attachment');
      position += bytesRead;
      offset += bytesRead;
    }
    return bytes;
  }
  async function* decrypted() {
    try {
      if (!(await exact(4)).equals(magic)) {
        yield decryptBytes(await file!.readFile(), `note:${id}`);
        return;
      }
      for (let offset = 0; offset < size;) {
        const length = (await exact(4)).readUInt32BE();
        if (length > chunkSize + 64) throw new Error('Invalid attachment frame');
        const bytes = decryptBytes(await exact(length), `note:${id}:${offset}`);
        if (bytes.length !== Math.min(size - offset, chunkSize)) throw new Error('Invalid attachment size');
        offset += bytes.length;
        yield bytes;
      }
    } finally { await file!.close(); }
  }
  return Readable.toWeb(Readable.from(decrypted(), { objectMode: false })) as ReadableStream<Uint8Array>;
}

export async function removeNoteFile(id: string) {
  await rm(join(directory, `${id}.enc`), { force: true });
  if (postgres) {
    await getPostgresDb()!.execute(sql`DELETE FROM hfi_note_files WHERE note_id = ${id}`);
  }
}
