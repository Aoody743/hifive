import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

Object.assign(process.env, {
  NODE_ENV: 'development', STORAGE_DRIVER: 'memory', REDIS_URL: '', DATABASE_URL: '',
  MASTER_ENCRYPTION_KEY: randomBytes(32).toString('hex'), JWT_SECRET: randomUUID(),
  HFI_UPLOAD_ORIGIN: '',
});
const { decodeAttachment, issueTicket } = await import('../dist/db/relay.js');
const { encryptBytes } = await import('../dist/security/crypto.js');

test('disabled relay leaves multipart available without PostgreSQL', async () => {
  assert.equal(await issueTicket(randomUUID(), 1048576), undefined);
});

test('read both original and browser-encrypted files and reject tampering', async () => {
  const id = randomUUID();
  const plain = randomBytes(70001);
  assert.deepEqual(decodeAttachment(encryptBytes(plain, 'note:' + id), id), plain);
  const raw = randomBytes(32);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = randomBytes(12);
  const sealed = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:Buffer.from(id) }, key, plain);
  const packet = Buffer.concat([Buffer.from('HFR1'), encryptBytes(raw, 'relay:' + id), iv, Buffer.from(sealed)]);
  assert.deepEqual(decodeAttachment(packet, id), plain);
  assert.throws(() => decodeAttachment(packet, randomUUID()));
  packet[78] ^= 1;
  assert.throws(() => decodeAttachment(packet, id));
});
