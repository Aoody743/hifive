import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../config/env.js';
import * as schema from './schema.js';

let pgPool: Pool | null = null;

export function getPostgresDb() {
  if (!env.DATABASE_URL) {
    return null;
  }
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 16,
    });
  }
  return drizzle(pgPool, { schema });
}

export async function closePostgresPool(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}
