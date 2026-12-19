import { mkdir, open, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { decryptBytes, encryptBytes } from '../security/crypto.js';
import { getPostgresDb } from './index.js';

// Attachments never enter the mutable console snapshot. Only server-issued note IDs address blobs.
const directory = join(env.HFI_DATA_DIR, 'note-files');
const legacyPostgres = env.NODE_ENV !== 'test' && env.STORAGE_DRIVER === 'postgres';
const magic = Buffer.from('HFI2');
const chunkSize = 1024 * 1024;

export async function putNoteFile(id: string, stream: Readable) {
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
    if (!legacyPostgres) return;
    const result = await getPostgresDb()!.execute(sql`SELECT payload FROM hfi_note_files WHERE note_id = ${id}`);
    const payload = result.rows[0]?.payload as Buffer | undefined;
    return payload && new Uint8Array(decryptBytes(payload, `note:${id}`));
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
  if (legacyPostgres) {
    await getPostgresDb()!.execute(sql`DELETE FROM hfi_note_files WHERE note_id = ${id}`);
  }
}
