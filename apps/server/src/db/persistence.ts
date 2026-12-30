import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { DEFAULT_AWS_QUICK_MODELS, DEFAULT_PLATFORM_NAME } from '@hfi/shared';
import { env } from '../config/env.js';
import { decryptSecret, encryptSecret } from '../security/crypto.js';
import { getPostgresDb } from './index.js';
import { store } from './store.js';
import { hashPassword } from '../security/hash.js';

// The console and gateway share one in-process store. Commit a consistent snapshot
// of the ledger, balances and configuration together, in mutation order.
let write: ((payload: string) => Promise<void>) | undefined;
let pending = Promise.resolve();
let committed = '';

export async function loadStore() {
  if (env.NODE_ENV === 'test') return;
  let payload: string | undefined;
  if (env.STORAGE_DRIVER === 'memory') {
    write = undefined;
  } else if (env.STORAGE_DRIVER === 'postgres') {
    const db = getPostgresDb();
    if (!db) throw new Error('Postgres storage requires DATABASE_URL');
    await db.execute(sql`CREATE TABLE IF NOT EXISTS hfi_console_state
      (id integer PRIMARY KEY, revision integer NOT NULL, payload text NOT NULL)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS hfi_note_files
      (note_id uuid PRIMARY KEY, payload bytea NOT NULL)`);
    // Transient encrypted parts can be discarded after a crash. Completed files
    // are still committed to the logged hfi_note_files table in a single statement.
    await db.execute(sql`CREATE UNLOGGED TABLE IF NOT EXISTS hfi_note_upload_parts
      (note_id uuid NOT NULL, part integer NOT NULL, payload bytea NOT NULL,
       created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (note_id, part))`);
    await db.execute(sql`DELETE FROM hfi_note_upload_parts WHERE created_at < now() - interval '1 day'`);
    const row = (await db.execute(sql`SELECT revision, payload FROM hfi_console_state WHERE id=1`)).rows[0];
    let revision = Number(row?.revision ?? 0);
    payload = row?.payload as string | undefined;
    write = async value => {
      const result = revision === 0
        ? await db.execute(sql`INSERT INTO hfi_console_state VALUES (1,1,${value})`)
        : await db.execute(sql`UPDATE hfi_console_state SET revision=revision+1,payload=${value}
            WHERE id=1 AND revision=${revision}`);
      if (result.rowCount !== 1) throw new Error('Concurrent console writer detected');
      revision++;
    };
  } else {
    await mkdir(env.HFI_DATA_DIR, { recursive: true, mode: 0o700 });
    const file = join(env.HFI_DATA_DIR, 'console-v1.enc');
    payload = await readFile(file, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return undefined;
    });
    write = async value => {
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, value, { mode: 0o600, flush: true });
      await rename(tmp, file);
    };
  }
  if (payload !== undefined) {
    committed = decryptSecret(payload);
    const state = JSON.parse(committed);
    if (!Array.isArray(state.users) || !Array.isArray(state.transactions)) throw new Error('Invalid console state');
    Object.assign(store, { notes: [], activities: [], activityAttempts: [] }, state);
    for (const attempt of store.activityAttempts) {
      if (!Number.isSafeInteger(attempt.version) || attempt.version < 0) attempt.version = 0;
    }
    const simulator = store.providers.find(provider => provider.id === '10000000-0000-4000-8000-000000000002'
      && provider.name === 'AWS-Quick-BuiltIn-Simulator' && provider.baseUrl === 'mock://aws-quick');
    if (simulator) simulator.status = 'disabled';
    // Only retire the original aliases when no operator has routed them elsewhere.
    for (const [suffix, publicId, label, upstream] of [
      ['5', 'claude-sonnet-4-6', 'Claude Sonnet 4.6 (Aliased to Smart)', 'smart'],
      ['6', 'gpt-5.4', 'GPT-5.4 (Aliased to Balanced)', 'balanced'],
    ] as const) {
      const alias = store.models.find(model => model.id === `30000000-0000-4000-8000-00000000000${suffix}`
        && model.publicModelId === publicId && model.displayName === label);
      if (!alias) continue;
      const rules = store.routingRules.filter(rule => rule.publicModelId === publicId);
      if (!rules.every(rule => rule.upstreamModelId === upstream && [1, 2].some(index =>
        rule.id === `40000000-0000-4000-8000-0000000000${suffix}${index}`
        && rule.providerId === `10000000-0000-4000-8000-00000000000${index}`))) continue;
      store.models = store.models.filter(model => model !== alias);
      store.routingRules = store.routingRules.filter(rule => rule.publicModelId !== publicId);
    }
    for (const model of store.models) {
      const seed = DEFAULT_AWS_QUICK_MODELS.find(m => m.publicModelId === model.publicModelId);
      if (seed && model.displayName === seed.displayName.replace(DEFAULT_PLATFORM_NAME, 'HFI')) {
        model.displayName = seed.displayName;
      }
    }
  } else if (env.NODE_ENV === 'production') {
    const email = process.env.HFI_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.HFI_ADMIN_PASSWORD;
    if (!email?.includes('@') || !password || password.length < 12) {
      throw new Error('First startup requires HFI_ADMIN_EMAIL and HFI_ADMIN_PASSWORD (12+ characters)');
    }
    const createdAt = new Date().toISOString();
    store.users.push({
      id: crypto.randomUUID(), email, username: 'hfi_admin', role: 'super_admin',
      passwordHash: hashPassword(password), status: 'active', creditBalance: 0,
      totalConsumed: 0, emailVerifiedAt: createdAt, createdAt,
    });
  }
  const legacyNames = new Set(['HFI Token Platform', 'HFI SuperIntelligence', 'HFI AI Platform']);
  if (legacyNames.has(store.systemSettings.platformName)) store.systemSettings.platformName = DEFAULT_PLATFORM_NAME;
  if (legacyNames.has(store.smtpConfig.fromName)) store.smtpConfig.fromName = DEFAULT_PLATFORM_NAME;
  await saveStore();
}

export function saveStore() {
  if (!write) return Promise.resolve();
  const next = pending.then(async () => {
    const snapshot = JSON.stringify(store);
    if (committed === snapshot) return;
    await write!(encryptSecret(snapshot));
    committed = snapshot;
  });
  pending = next.catch(() => {});
  return next;
}
