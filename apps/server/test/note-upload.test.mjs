import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';

Object.assign(process.env, {
  NODE_ENV: 'development', STORAGE_DRIVER: 'postgres', REDIS_URL: '',
  DATABASE_URL: 'postgresql://localhost:1/unused',
  JWT_SECRET: randomBytes(32).toString('hex'), MASTER_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
});
const { getPostgresDb, closePostgresPool } = await import('../dist/db/index.js');
const { putNoteFile } = await import('../dist/db/note-files.js');
const { decryptBytes } = await import('../dist/security/crypto.js');
const pool = getPostgresDb().$client;
after(closePostgresPool);
const MiB = 1024 * 1024;

test('small uploads use one insert with the existing note envelope', async t => {
  const id = randomUUID();
  const bytes = randomBytes(MiB);
  const query = t.mock.method(pool, 'query', async () => ({ rowCount: 1 }));
  assert.equal(await putNoteFile(id, Readable.from([bytes])), bytes.length);
  assert.equal(query.mock.callCount(), 1);
  const [{ text }, [key, payload]] = query.mock.calls[0].arguments;
  assert.match(text, /INSERT INTO hfi_note_files/);
  assert.equal(key, id);
  assert.deepEqual(decryptBytes(payload, 'note:' + id), bytes);
});

test('large uploads start before EOF, cap pending writes and keep the original envelope', async t => {
  const id = randomUUID();
  const bytes = randomBytes(3 * MiB + 17);
  const stream = new PassThrough();
  const gates = [Promise.withResolvers(), Promise.withResolvers()];
  const parts = [];
  let stored;
  t.mock.method(pool, 'query', async ({ text }, params) => {
    if (text.includes('INSERT INTO hfi_note_upload_parts')) {
      const [key, index, payload] = params;
      assert.equal(key, id);
      parts[index] = payload;
      await gates[index]?.promise;
    } else {
      assert.match(text, /string_agg.*ORDER BY part/);
      const [key, note, header, tail, count, stagedSize] = params;
      assert.equal(key, id);
      assert.equal(note, id);
      assert.equal(count, 3);
      assert.equal(stagedSize, 3 * MiB);
      stored = Buffer.concat([header, ...parts, tail]);
    }
    return { rowCount: 1 };
  });
  const result = putNoteFile(id, stream);
  stream.write(bytes);
  await setImmediate();
  assert.equal(parts.length, 2);
  assert.ok(!parts[0].equals(bytes.subarray(0, MiB)));
  assert.equal(stored, undefined);
  gates[1].resolve();
  gates[0].resolve();
  stream.end();
  assert.equal(await result, bytes.length);
  assert.deepEqual(decryptBytes(stored, 'note:' + id), bytes);
});

test('failed transfers drain outstanding writes before removing their own staged bytes', async t => {
  const id = randomUUID();
  const completed = [];
  t.mock.method(pool, 'query', async ({ text }, [key, index]) => {
    assert.equal(key, id);
    if (text.includes('INSERT INTO hfi_note_upload_parts')) {
      if (index === 1) throw new Error('write failed');
      await setImmediate();
      completed.push('insert');
    } else {
      assert.match(text, /^DELETE FROM hfi_note_upload_parts WHERE note_id/);
      completed.push('cleanup');
    }
  });
  await assert.rejects(putNoteFile(id, Readable.from([randomBytes(2 * MiB + 1)])), /write failed/);
  assert.deepEqual(completed, ['insert', 'cleanup']);
});

test('oversized multipart requests return 413 and never publish partial files', async t => {
  const { createApp } = await import('../dist/app.js');
  const { store } = await import('../dist/db/store.js');
  const { signAccessToken } = await import('../dist/security/jwt.js');
  const user = store.users[1];
  const token = await signAccessToken({ sub: user.id, role: user.role, email: user.email, username: user.username });
  const statements = [];
  t.mock.method(pool, 'query', async ({ text }) => {
    statements.push(text);
    return { rowCount: 1 };
  });
  // Reuse a single block so the test doesn't allocate a 50 MiB FormData payload.
  const block = Buffer.alloc(MiB, 65);
  const stream = Readable.from((function* () {
    yield Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="sample.pdf"\r\n\r\n');
    for (let i = 0; i < 50; i++) yield block;
    yield Buffer.from('x\r\n--boundary--\r\n');
  })());
  const response = await createApp().request('/api/v1/notes', {
    method: 'POST', duplex: 'half', body: Readable.toWeb(stream),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/form-data; boundary=boundary' },
  });
  assert.equal(response.status, 413);
  assert.ok(statements.some(text => text.startsWith('DELETE FROM hfi_note_upload_parts')));
  assert.ok(!statements.some(text => text.includes('INSERT INTO hfi_note_files')));
  assert.equal(store.notes.length, 0);
});
