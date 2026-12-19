import {
  bigserial,
  boolean,
  char,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  username: varchar('username', { length: 64 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 24 }).notNull().default('user'),
  status: varchar('status', { length: 24 }).notNull().default('active'),
  creditBalance: numeric('credit_balance', { precision: 18, scale: 6 }).notNull().default('0'),
  totalConsumed: numeric('total_consumed', { precision: 18, scale: 6 }).notNull().default('0'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  refreshTokenHash: char('refresh_token_hash', { length: 64 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const emailVerificationCodes = pgTable('email_verification_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull(),
  purpose: varchar('purpose', { length: 32 }).notNull(),
  codeHash: char('code_hash', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  attempts: smallint('attempts').notNull().default(0),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  ipAddress: varchar('ip_address', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const emailLogs = pgTable('email_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  toEmail: varchar('to_email', { length: 255 }).notNull(),
  templateKey: varchar('template_key', { length: 32 }).notNull(),
  subject: varchar('subject', { length: 255 }).notNull(),
  status: varchar('status', { length: 24 }).notNull(),
  providerMessageId: varchar('provider_message_id', { length: 128 }),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  keyPrefix: varchar('key_prefix', { length: 32 }).notNull(),
  keyHash: char('key_hash', { length: 64 }).notNull().unique(),
  status: varchar('status', { length: 24 }).notNull().default('active'),
  quotaLimit: numeric('quota_limit', { precision: 18, scale: 6 }),
  quotaUsed: numeric('quota_used', { precision: 18, scale: 6 }).notNull().default('0'),
  rpmLimit: integer('rpm_limit').notNull().default(60),
  tpmLimit: integer('tpm_limit').notNull().default(300000),
  allowedModels: jsonb('allowed_models').$type<string[]>().notNull().default([]),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const upstreamProviders = pgTable('upstream_providers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 80 }).notNull(),
  kind: varchar('kind', { length: 32 }).notNull(),
  baseUrl: text('base_url').notNull(),
  adminUrl: text('admin_url'),
  authMode: varchar('auth_mode', { length: 24 }).notNull().default('bearer'),
  secretEncrypted: text('secret_encrypted').notNull().default(''),
  adapterConfig: jsonb('adapter_config').$type<Record<string, unknown>>().notNull().default({}),
  status: varchar('status', { length: 24 }).notNull().default('active'),
  discoveredModels: jsonb('discovered_models').$type<string[]>().notNull().default([]),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const upstreamAccounts = pgTable('upstream_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  providerId: uuid('provider_id')
    .notNull()
    .references(() => upstreamProviders.id, { onDelete: 'cascade' }),
  label: varchar('label', { length: 80 }).notNull(),
  credentialsEncrypted: text('credentials_encrypted').notNull().default(''),
  weight: integer('weight').notNull().default(100),
  priority: integer('priority').notNull().default(10),
  maxConcurrency: integer('max_concurrency').notNull().default(2),
  rpmLimit: integer('rpm_limit'),
  healthStatus: varchar('health_status', { length: 24 }).notNull().default('healthy'),
  cooldownUntil: timestamp('cooldown_until', { withTimezone: true }),
  lastError: text('last_error'),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const modelPricing = pgTable('model_pricing', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicModelId: varchar('public_model_id', { length: 128 }).notNull().unique(),
  displayName: varchar('display_name', { length: 128 }).notNull(),
  inputPricePer1m: numeric('input_price_per_1m', { precision: 18, scale: 6 }).notNull(),
  outputPricePer1m: numeric('output_price_per_1m', { precision: 18, scale: 6 }).notNull(),
  cacheReadPricePer1m: numeric('cache_read_price_per_1m', { precision: 18, scale: 6 }).notNull().default('0'),
  cacheWritePricePer1m: numeric('cache_write_price_per_1m', { precision: 18, scale: 6 }).notNull().default('0'),
  contextWindow: integer('context_window').notNull().default(200000),
  capabilities: jsonb('capabilities').$type<string[]>().notNull().default([]),
  enabled: boolean('enabled').notNull().default(true),
  description: text('description').notNull().default(''),
});

export const channelGroups = pgTable('channel_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 64 }).notNull().unique(),
  description: text('description').notNull().default(''),
  rateMultiplier: numeric('rate_multiplier', { precision: 10, scale: 4 }).notNull().default('1.0'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const routingRules = pgTable('routing_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicModelId: varchar('public_model_id', { length: 128 }).notNull(),
  providerId: uuid('provider_id')
    .notNull()
    .references(() => upstreamProviders.id, { onDelete: 'cascade' }),
  upstreamModelId: varchar('upstream_model_id', { length: 128 }).notNull(),
  strategy: varchar('strategy', { length: 24 }).notNull().default('least_inflight'),
  priority: integer('priority').notNull().default(10),
  weight: integer('weight').notNull().default(100),
  isFallback: boolean('is_fallback').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const requestLogs = pgTable('request_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  traceId: varchar('trace_id', { length: 48 }).notNull(),
  userId: uuid('user_id').notNull(),
  apiKeyId: uuid('api_key_id').notNull(),
  providerId: uuid('provider_id'),
  accountId: uuid('account_id'),
  ingressProtocol: varchar('ingress_protocol', { length: 24 }).notNull(),
  publicModelId: varchar('public_model_id', { length: 128 }).notNull(),
  upstreamModelId: varchar('upstream_model_id', { length: 128 }),
  resolvedModelId: varchar('resolved_model_id', { length: 128 }),
  isStream: boolean('is_stream').notNull().default(false),
  httpStatus: smallint('http_status').notNull(),
  ttftMs: integer('ttft_ms'),
  durationMs: integer('duration_ms').notNull(),
  retryCount: smallint('retry_count').notNull().default(0),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
  cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
  costUsd: numeric('cost_usd', { precision: 18, scale: 6 }).notNull().default('0'),
  errorCode: varchar('error_code', { length: 64 }),
  errorMessage: text('error_message'),
  clientIp: varchar('client_ip', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const creditTransactions = pgTable('credit_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 24 }).notNull(),
  amount: numeric('amount', { precision: 18, scale: 6 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 18, scale: 6 }).notNull(),
  refTraceId: varchar('ref_trace_id', { length: 48 }),
  note: text('note').notNull().default(''),
  operatorId: uuid('operator_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const redemptionCodes = pgTable('redemption_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  codeHash: char('code_hash', { length: 64 }).notNull().unique(),
  codePrefix: varchar('code_prefix', { length: 24 }).notNull(),
  creditAmount: numeric('credit_amount', { precision: 18, scale: 6 }).notNull(),
  maxUses: integer('max_uses').notNull().default(1),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  actorId: uuid('actor_id').notNull(),
  actorEmail: varchar('actor_email', { length: 255 }).notNull(),
  action: varchar('action', { length: 64 }).notNull(),
  targetType: varchar('target_type', { length: 32 }).notNull(),
  targetId: varchar('target_id', { length: 64 }).notNull(),
  diffSummary: jsonb('diff_summary').$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: varchar('ip_address', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
