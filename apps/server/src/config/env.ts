import crypto from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { DEFAULT_PLATFORM_NAME } from '@hfi/shared';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  PUBLIC_URL: z.string().default('http://127.0.0.1:5173'),
  WEB_ORIGIN: z.string().default('http://127.0.0.1:5173'),
  STORAGE_DRIVER: z.enum(['memory', 'file', 'postgres']).default('file'),
  HFI_DATA_DIR: z.string().default('.hfi-data'),
  DATABASE_URL: z.string().default(''),
  REDIS_URL: z.string().default(''),
  JWT_SECRET: z.string().default(''),
  MASTER_ENCRYPTION_KEY: z.string().default(''),
  SMTP_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM_NAME: z.string().default(DEFAULT_PLATFORM_NAME),
  SMTP_FROM_EMAIL: z.string().default('noreply@hfi.local'),
  REQUIRE_EMAIL_VERIFICATION: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  DEFAULT_MAGPIE_URL: z.string().default('http://127.0.0.1:3425/v1'),
  DEFAULT_MAGPIE_KEY: z.string().default(''),
});

const parsed = envSchema.parse(process.env);

function localKey(name: string) {
  if (parsed.NODE_ENV === 'production') throw new Error(`Configure ${name} for production`);
  if (parsed.STORAGE_DRIVER === 'memory' || parsed.NODE_ENV === 'test') return crypto.randomBytes(32).toString('hex');
  mkdirSync(parsed.HFI_DATA_DIR, {recursive:true, mode:0o700});
  const path = join(parsed.HFI_DATA_DIR, name);
  try {
    writeFileSync(path, crypto.randomBytes(32).toString('hex'), {flag:'wx', mode:0o600});
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return readFileSync(path, 'utf8').trim();
}

const ephemeralJwtSecret =
  parsed.JWT_SECRET.trim() ||
  localKey('JWT_SECRET');

const ephemeralMasterKey =
  parsed.MASTER_ENCRYPTION_KEY.trim() ||
  localKey('MASTER_ENCRYPTION_KEY');


export const env = {
  ...parsed,
  JWT_SECRET: ephemeralJwtSecret,
  MASTER_ENCRYPTION_KEY: ephemeralMasterKey,
};
