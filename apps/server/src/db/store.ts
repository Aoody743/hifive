import crypto from 'node:crypto';
import {
  DEFAULT_AWS_QUICK_MODELS,
  DEFAULT_PLATFORM_NAME,
  type AdapterKind,
  type EmailTemplateKey,
  type PublicUser,
  type SystemSettingsInput,
  type UserRole,
} from '@hfi/shared';
import { env } from '../config/env.js';
import { encryptSecret } from '../security/crypto.js';
import { hashPassword, sha256Hex } from '../security/hash.js';

export interface UserRecord {
  nickname?: string;
  avatar?: string;
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  status: 'active' | 'suspended';
  creditBalance: number;
  totalConsumed: number;
  emailVerifiedAt: string | null;
  createdAt: string;
}

export interface NoteRecord {
  id: string;
  userId: string;
  // Absent on historical posts and clients that did not display the attribution notice.
  author?: string;
  courseId: string;
  title: string;
  body: string;
  file?: { name: string; size: number };
  createdAt: string;
}

export interface ActivityAnswerRecord {
  gapId: string;
  answer: string;
  acceptedAnswers: string[];
  explanation: string;
}

export interface ActivityRecord {
  id: string;
  userId: string;
  courseId: string;
  grade: 'Y9' | 'Y10';
  type: 'toefl.complete_the_words';
  title: string;
  topic: string;
  difficulty: string;
  passage: import('@hfi/shared').ActivitySegment[];
  answerKey: ActivityAnswerRecord[];
  model: string;
  createdAt: string;
}

export interface ActivityAttemptRecord {
  id: string;
  userId: string;
  activityId: string;
  status: 'in_progress' | 'submitted';
  responses: Record<string, string>;
  version: number;
  startedAt: string;
  updatedAt: string;
  result?: import('@hfi/shared').ActivityResult;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: number;
  revokedAt: number | null;
}

export interface EmailCodeRecord {
  id: string;
  email: string;
  purpose: 'register' | 'reset_password';
  codeHash: string;
  expiresAt: number;
  attempts: number;
  consumedAt: number | null;
  ipAddress: string;
  createdAt: string;
}

export interface EmailLogRecord {
  id: string;
  toEmail: string;
  templateKey: EmailTemplateKey;
  subject: string;
  status: 'sent' | 'dev_preview' | 'failed';
  providerMessageId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  status: 'active' | 'disabled';
  quotaLimit: number | null;
  quotaUsed: number;
  rpmLimit: number;
  tpmLimit: number;
  allowedModels: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface UpstreamProviderRecord {
  id: string;
  name: string;
  kind: AdapterKind;
  baseUrl: string;
  adminUrl: string;
  authMode: 'bearer' | 'x-api-key' | 'custom_header' | 'none';
  secretEncrypted: string;
  adapterConfig: {
    passMagpieSession?: boolean;
    stripTemperature?: boolean;
    defaultEffort?: 'off' | 'low' | 'medium' | 'high' | 'max';
    timeoutMs?: number;
    anthropicVersion?: string;
    customHeaders?: Record<string, string>;
  };
  status: 'active' | 'disabled';
  discoveredModels: string[];
  lastSyncAt: string | null;
  createdAt: string;
}

export interface UpstreamAccountRecord {
  id: string;
  providerId: string;
  label: string;
  credentialsEncrypted: string;
  weight: number;
  priority: number;
  maxConcurrency: number;
  rpmLimit: number | null;
  healthStatus: 'healthy' | 'cooldown' | 'exhausted' | 'disabled';
  cooldownUntil: string | null;
  lastError: string | null;
  note: string;
  createdAt: string;
}

export interface VirtualModelRecord {
  id: string;
  publicModelId: string;
  displayName: string;
  inputPricePer1m: number;
  outputPricePer1m: number;
  cacheReadPricePer1m: number;
  cacheWritePricePer1m: number;
  contextWindow: number;
  capabilities: string[];
  enabled: boolean;
  description: string;
}

export interface RoutingRuleRecord {
  scope?: 'both' | 'chat' | 'api';
  id: string;
  publicModelId: string;
  providerId: string;
  upstreamModelId: string;
  strategy: 'least_inflight' | 'priority' | 'weighted_rr';
  priority: number;
  weight: number;
  isFallback: boolean;
  enabled: boolean;
  createdAt: string;
}

export interface RequestLogRecord {
  id: number;
  traceId: string;
  userId: string;
  apiKeyId: string;
  keyPrefix: string;
  providerId: string | null;
  providerName: string | null;
  accountId: string | null;
  accountLabel: string | null;
  ingressProtocol: 'openai_chat' | 'openai_responses' | 'anthropic_messages' | 'playground';
  publicModelId: string;
  upstreamModelId: string | null;
  resolvedModelId: string | null;
  isStream: boolean;
  httpStatus: number;
  ttftMs: number | null;
  durationMs: number;
  retryCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  errorCode: string | null;
  errorMessage: string | null;
  clientIp: string;
  createdAt: string;
}

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  type: 'consume' | 'admin_adjust' | 'redeem' | 'refund';
  amount: number;
  balanceAfter: number;
  refTraceId: string | null;
  note: string;
  operatorId: string | null;
  createdAt: string;
}

export interface RedemptionCodeRecord {
  id: string;
  codeHash: string;
  codePrefix: string;
  rawCodeHint?: string;
  creditAmount: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  diffSummary: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface SmtpConfigStored {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEncrypted: string;
  fromName: string;
  fromEmail: string;
}

export function toPublicUser(u: UserRecord): PublicUser {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    nickname: u.nickname,
    avatar: u.avatar,
    role: u.role,
    status: u.status,
    creditBalance: Number(u.creditBalance.toFixed(6)),
    totalConsumed: Number(u.totalConsumed.toFixed(6)),
    emailVerifiedAt: u.emailVerifiedAt,
    createdAt: u.createdAt,
  };
}

class PlatformStore {
  users: UserRecord[] = [];
  notes: NoteRecord[] = [];
  activities: ActivityRecord[] = [];
  activityAttempts: ActivityAttemptRecord[] = [];
  sessions: SessionRecord[] = [];
  emailCodes: EmailCodeRecord[] = [];
  emailLogs: EmailLogRecord[] = [];
  apiKeys: ApiKeyRecord[] = [];
  providers: UpstreamProviderRecord[] = [];
  accounts: UpstreamAccountRecord[] = [];
  modelAccess?: import('../modelAccess.js').ModelAccess;
  models: VirtualModelRecord[] = [];
  routingRules: RoutingRuleRecord[] = [];
  requestLogs: RequestLogRecord[] = [];
  lastEvictedRequest: Record<string, number> = {};
  transactions: CreditTransactionRecord[] = [];
  redemptionCodes: RedemptionCodeRecord[] = [];
  auditLogs: AuditLogRecord[] = [];

  systemSettings: SystemSettingsInput = {
    platformName: DEFAULT_PLATFORM_NAME,
    allowRegistration: true,
    requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    defaultUserCredit: 5.0,
    logRetentionDays: 90,
    storePromptContent: false,
  };

  smtpConfig: SmtpConfigStored = {
    enabled: env.SMTP_ENABLED,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    user: env.SMTP_USER,
    passEncrypted: env.SMTP_PASS ? encryptSecret(env.SMTP_PASS) : '',
    fromName: env.SMTP_FROM_NAME,
    fromEmail: env.SMTP_FROM_EMAIL,
  };

  private logSeq = 1000;
  private auditSeq = 100;

  constructor() {
    if (env.NODE_ENV !== 'production') this.seed();
  }

  nextLogId(): number {
    this.logSeq += 1;
    return this.logSeq;
  }

  nextAuditId(): number {
    this.auditSeq += 1;
    return this.auditSeq;
  }

  private seed(): void {
    const now = Date.now();
    const iso = (offsetMin = 0) => new Date(now - offsetMin * 60_000).toISOString();

    const adminId = '00000000-0000-4000-8000-000000000001';
    const devId = '00000000-0000-4000-8000-000000000002';

    this.users.push(
      {
        id: adminId,
        email: 'admin@hfi.local',
        username: 'hfi_admin',
        passwordHash: hashPassword('Admin123456!'),
        role: 'super_admin',
        status: 'active',
        creditBalance: 500.0,
        totalConsumed: 18.425,
        emailVerifiedAt: iso(1440),
        createdAt: iso(1440),
      },
      {
        id: devId,
        email: 'dev@hfi.local',
        username: 'hfi_dev',
        passwordHash: hashPassword('User123456!'),
        role: 'user',
        status: 'active',
        creditBalance: 25.0,
        totalConsumed: 4.182,
        emailVerifiedAt: iso(720),
        createdAt: iso(720),
      },
    );

    const pMagpie = '10000000-0000-4000-8000-000000000001';
    const pAwsBridge = '10000000-0000-4000-8000-000000000002';
    const pOpenAI = '10000000-0000-4000-8000-000000000003';
    const pAnthropic = '10000000-0000-4000-8000-000000000004';
    const pNewApi = '10000000-0000-4000-8000-000000000005';

    this.providers.push(
      {
        id: pMagpie,
        name: 'Linux-Magpie-Main',
        kind: 'magpie_gateway',
        baseUrl: env.DEFAULT_MAGPIE_URL,
        adminUrl: 'http://127.0.0.1:3430',
        authMode: 'bearer',
        secretEncrypted: env.DEFAULT_MAGPIE_KEY ? encryptSecret(env.DEFAULT_MAGPIE_KEY) : '',
        adapterConfig: {
          passMagpieSession: true,
          stripTemperature: true,
          defaultEffort: 'medium',
          timeoutMs: 120000,
        },
        status: 'active',
        discoveredModels: ['fast', 'balanced', 'smart', 'advanced'],
        lastSyncAt: iso(25),
        createdAt: iso(1400),
      },
      {
        id: pAwsBridge,
        name: 'AWS-Quick-BuiltIn-Simulator',
        kind: 'aws_quick_bridge',
        baseUrl: 'mock://aws-quick',
        adminUrl: '',
        authMode: 'none',
        secretEncrypted: '',
        adapterConfig: {
          passMagpieSession: true,
          stripTemperature: true,
          defaultEffort: 'medium',
          timeoutMs: 120000,
        },
        status: 'disabled',
        discoveredModels: ['fast', 'balanced', 'smart', 'advanced'],
        lastSyncAt: iso(15),
        createdAt: iso(1300),
      },
      {
        id: pOpenAI,
        name: 'OpenAI-Direct-Fallback',
        kind: 'openai_compat',
        baseUrl: 'https://api.openai.com/v1',
        adminUrl: '',
        authMode: 'bearer',
        secretEncrypted: '',
        adapterConfig: { timeoutMs: 90000 },
        status: 'disabled',
        discoveredModels: ['gpt-5.4', 'gpt-5-mini'],
        lastSyncAt: null,
        createdAt: iso(1200),
      },
      {
        id: pAnthropic,
        name: 'Anthropic-Claude-Backup',
        kind: 'anthropic_compat',
        baseUrl: 'https://api.anthropic.com/v1',
        adminUrl: '',
        authMode: 'x-api-key',
        secretEncrypted: '',
        adapterConfig: { anthropicVersion: '2023-06-01', timeoutMs: 120000 },
        status: 'disabled',
        discoveredModels: ['claude-sonnet-4-6', 'claude-opus-4-6'],
        lastSyncAt: null,
        createdAt: iso(1100),
      },
      {
        id: pNewApi,
        name: 'NewAPI-Relay-Pool',
        kind: 'new_api_relay',
        baseUrl: 'http://127.0.0.1:3000/v1',
        adminUrl: '',
        authMode: 'bearer',
        secretEncrypted: '',
        adapterConfig: { timeoutMs: 90000 },
        status: 'disabled',
        discoveredModels: ['claude-sonnet-4-6', 'gpt-5.4'],
        lastSyncAt: null,
        createdAt: iso(1000),
      },
    );

    const aQuick1 = '20000000-0000-4000-8000-000000000001';
    const aQuick2 = '20000000-0000-4000-8000-000000000002';
    const aQuick3 = '20000000-0000-4000-8000-000000000003';
    const aSim = '20000000-0000-4000-8000-000000000004';

    this.accounts.push(
      {
        id: aQuick1,
        providerId: pMagpie,
        label: 'AWS-Quick-Slot-01 (Main)',
        credentialsEncrypted: '',
        weight: 100,
        priority: 10,
        maxConcurrency: 2,
        rpmLimit: 30,
        healthStatus: 'healthy',
        cooldownUntil: null,
        lastError: null,
        note: 'Linux Magpie primary consumer OAuth pool slot (maxConcurrency=2)',
        createdAt: iso(1300),
      },
      {
        id: aQuick2,
        providerId: pMagpie,
        label: 'AWS-Quick-Slot-02 (Standby)',
        credentialsEncrypted: '',
        weight: 100,
        priority: 10,
        maxConcurrency: 2,
        rpmLimit: 30,
        healthStatus: 'healthy',
        cooldownUntil: null,
        lastError: null,
        note: 'Secondary Magpie consumer OAuth slot (incognito isolated)',
        createdAt: iso(1200),
      },
      {
        id: aQuick3,
        providerId: pMagpie,
        label: 'AWS-Quick-Slot-03 (RateLimited)',
        credentialsEncrypted: '',
        weight: 80,
        priority: 20,
        maxConcurrency: 2,
        rpmLimit: 30,
        healthStatus: 'cooldown',
        cooldownUntil: new Date(now + 4 * 60_000).toISOString(),
        lastError: 'HTTP 429 from upstream; Retry-After 240s',
        note: 'Demonstrates automatic cooldown eviction & failover',
        createdAt: iso(1100),
      },
      {
        id: aSim,
        providerId: pAwsBridge,
        label: 'Simulated-Quick-Worker-01',
        credentialsEncrypted: '',
        weight: 100,
        priority: 50,
        maxConcurrency: 2,
        rpmLimit: 120,
        healthStatus: 'healthy',
        cooldownUntil: null,
        lastError: null,
        note: 'Zero-dependency built-in SSE simulator when real Magpie is unreachable',
        createdAt: iso(1000),
      },
    );

    DEFAULT_AWS_QUICK_MODELS.forEach((m, idx) => {
      this.models.push({
        id: `30000000-0000-4000-8000-00000000000${idx + 1}`,
        publicModelId: m.publicModelId,
        displayName: m.displayName,
        inputPricePer1m: m.inputPricePer1m,
        outputPricePer1m: m.outputPricePer1m,
        cacheReadPricePer1m: m.cacheReadPricePer1m,
        cacheWritePricePer1m: m.cacheWritePricePer1m,
        contextWindow: m.contextWindow,
        capabilities: m.capabilities,
        enabled: true,
        description: m.description,
      });

      this.routingRules.push(
        {
          id: `40000000-0000-4000-8000-0000000000${idx + 1}1`,
          publicModelId: m.publicModelId,
          providerId: pMagpie,
          upstreamModelId: m.upstreamModelId,
          strategy: 'least_inflight',
          priority: 10,
          weight: 100,
          isFallback: false,
          enabled: true,
          createdAt: iso(1000),
        },
        {
          id: `40000000-0000-4000-8000-0000000000${idx + 1}2`,
          publicModelId: m.publicModelId,
          providerId: pAwsBridge,
          upstreamModelId: m.upstreamModelId,
          strategy: 'least_inflight',
          priority: 90,
          weight: 50,
          isFallback: true,
          enabled: true,
          createdAt: iso(1000),
        },
      );
    });

    const k1 = '50000000-0000-4000-8000-000000000001';
    const k2 = '50000000-0000-4000-8000-000000000002';

    this.apiKeys.push(
      {
        id: k1,
        userId: adminId,
        name: 'Claude Code Workstation',
        keyPrefix: 'sk-hfi-demo...0001',
        keyHash: sha256Hex('sk-hfi-demo-admin-key-000000000000000001'),
        status: 'active',
        quotaLimit: 200,
        quotaUsed: 18.425,
        rpmLimit: 120,
        tpmLimit: 600000,
        allowedModels: [],
        expiresAt: null,
        lastUsedAt: iso(4),
        createdAt: iso(1300),
      },
      {
        id: k2,
        userId: devId,
        name: 'Codex CLI Staging',
        keyPrefix: 'sk-hfi-dev0...0002',
        keyHash: sha256Hex('sk-hfi-demo-user-key-0000000000000000002'),
        status: 'active',
        quotaLimit: 50,
        quotaUsed: 4.182,
        rpmLimit: 60,
        tpmLimit: 300000,
        allowedModels: ['hfi-fast', 'hfi-balanced', 'hfi-smart'],
        expiresAt: null,
        lastUsedAt: iso(18),
        createdAt: iso(600),
      },
    );

    const sampleLogs: Array<Partial<RequestLogRecord> & { offsetMin: number }> = [
      {
        offsetMin: 4,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick1,
        accountLabel: 'AWS-Quick-Slot-01 (Main)',
        ingressProtocol: 'anthropic_messages',
        publicModelId: 'claude-sonnet-4-6',
        upstreamModelId: 'smart',
        resolvedModelId: 'us.anthropic.claude-sonnet-4-6',
        isStream: true,
        httpStatus: 200,
        ttftMs: 412,
        durationMs: 3280,
        retryCount: 0,
        inputTokens: 14200,
        outputTokens: 1180,
        cacheReadTokens: 9400,
        cacheWriteTokens: 0,
        costUsd: 0.06312,
      },
      {
        offsetMin: 11,
        userId: devId,
        apiKeyId: k2,
        keyPrefix: 'sk-hfi-dev0...0002',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick2,
        accountLabel: 'AWS-Quick-Slot-02 (Standby)',
        ingressProtocol: 'openai_responses',
        publicModelId: 'hfi-fast',
        upstreamModelId: 'fast',
        resolvedModelId: 'us.anthropic.claude-haiku-4-5',
        isStream: true,
        httpStatus: 200,
        ttftMs: 248,
        durationMs: 1490,
        retryCount: 1,
        inputTokens: 3400,
        outputTokens: 620,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.004704,
      },
      {
        offsetMin: 23,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick3,
        accountLabel: 'AWS-Quick-Slot-03 (RateLimited)',
        ingressProtocol: 'openai_chat',
        publicModelId: 'hfi-advanced',
        upstreamModelId: 'advanced',
        resolvedModelId: null,
        isStream: false,
        httpStatus: 429,
        ttftMs: null,
        durationMs: 380,
        retryCount: 2,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0,
        errorCode: 'hfi_upstream_exhausted',
        errorMessage: 'Upstream returned 429; Retry-After=240s',
      },
      {
        offsetMin: 42,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pAwsBridge,
        providerName: 'AWS-Quick-BuiltIn-Simulator',
        accountId: aSim,
        accountLabel: 'Simulated-Quick-Worker-01',
        ingressProtocol: 'playground',
        publicModelId: 'hfi-smart',
        upstreamModelId: 'smart',
        resolvedModelId: 'aws-quick/smart-sim',
        isStream: true,
        httpStatus: 200,
        ttftMs: 185,
        durationMs: 1820,
        retryCount: 0,
        inputTokens: 1240,
        outputTokens: 480,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.01092,
      },
      {
        offsetMin: 68,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick1,
        accountLabel: 'AWS-Quick-Slot-01 (Main)',
        ingressProtocol: 'anthropic_messages',
        publicModelId: 'claude-sonnet-4-6',
        upstreamModelId: 'smart',
        resolvedModelId: 'us.anthropic.claude-sonnet-4-6',
        isStream: true,
        httpStatus: 200,
        ttftMs: 365,
        durationMs: 4120,
        retryCount: 0,
        inputTokens: 18600,
        outputTokens: 2140,
        cacheReadTokens: 12800,
        cacheWriteTokens: 0,
        costUsd: 0.09174,
      },
      {
        offsetMin: 95,
        userId: devId,
        apiKeyId: k2,
        keyPrefix: 'sk-hfi-dev0...0002',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick2,
        accountLabel: 'AWS-Quick-Slot-02 (Standby)',
        ingressProtocol: 'openai_responses',
        publicModelId: 'gpt-5.4',
        upstreamModelId: 'balanced',
        resolvedModelId: 'aws-quick/balanced',
        isStream: true,
        httpStatus: 200,
        ttftMs: 290,
        durationMs: 2150,
        retryCount: 0,
        inputTokens: 6400,
        outputTokens: 980,
        cacheReadTokens: 2100,
        cacheWriteTokens: 0,
        costUsd: 0.026325,
      },
      {
        offsetMin: 132,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick1,
        accountLabel: 'AWS-Quick-Slot-01 (Main)',
        ingressProtocol: 'openai_chat',
        publicModelId: 'hfi-balanced',
        upstreamModelId: 'balanced',
        resolvedModelId: 'aws-quick/balanced',
        isStream: true,
        httpStatus: 200,
        ttftMs: 310,
        durationMs: 2420,
        retryCount: 0,
        inputTokens: 8900,
        outputTokens: 1320,
        cacheReadTokens: 4200,
        cacheWriteTokens: 0,
        costUsd: 0.0292,
      },
      {
        offsetMin: 175,
        userId: devId,
        apiKeyId: k2,
        keyPrefix: 'sk-hfi-dev0...0002',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick2,
        accountLabel: 'AWS-Quick-Slot-02 (Standby)',
        ingressProtocol: 'openai_chat',
        publicModelId: 'hfi-fast',
        upstreamModelId: 'fast',
        resolvedModelId: 'aws-quick/fast',
        isStream: false,
        httpStatus: 200,
        ttftMs: 195,
        durationMs: 920,
        retryCount: 0,
        inputTokens: 2100,
        outputTokens: 310,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.002672,
      },
      {
        offsetMin: 210,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick1,
        accountLabel: 'AWS-Quick-Slot-01 (Main)',
        ingressProtocol: 'anthropic_messages',
        publicModelId: 'hfi-smart',
        upstreamModelId: 'smart',
        resolvedModelId: 'aws-quick/smart',
        isStream: true,
        httpStatus: 200,
        ttftMs: 440,
        durationMs: 5340,
        retryCount: 1,
        inputTokens: 22400,
        outputTokens: 2890,
        cacheReadTokens: 15000,
        cacheWriteTokens: 0,
        costUsd: 0.11505,
      },
      {
        offsetMin: 265,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick2,
        accountLabel: 'AWS-Quick-Slot-02 (Standby)',
        ingressProtocol: 'openai_responses',
        publicModelId: 'hfi-advanced',
        upstreamModelId: 'advanced',
        resolvedModelId: 'aws-quick/advanced',
        isStream: true,
        httpStatus: 200,
        ttftMs: 520,
        durationMs: 6810,
        retryCount: 0,
        inputTokens: 16200,
        outputTokens: 3100,
        cacheReadTokens: 6400,
        cacheWriteTokens: 0,
        costUsd: 0.1617,
      },
      {
        offsetMin: 315,
        userId: devId,
        apiKeyId: k2,
        keyPrefix: 'sk-hfi-dev0...0002',
        providerId: pAwsBridge,
        providerName: 'AWS-Quick-BuiltIn-Simulator',
        accountId: aSim,
        accountLabel: 'Simulated-Quick-Worker-01',
        ingressProtocol: 'playground',
        publicModelId: 'hfi-balanced',
        upstreamModelId: 'balanced',
        resolvedModelId: 'aws-quick/balanced-sim',
        isStream: true,
        httpStatus: 200,
        ttftMs: 168,
        durationMs: 1540,
        retryCount: 0,
        inputTokens: 1850,
        outputTokens: 540,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.00802,
      },
      {
        offsetMin: 390,
        userId: adminId,
        apiKeyId: k1,
        keyPrefix: 'sk-hfi-demo...0001',
        providerId: pMagpie,
        providerName: 'Linux-Magpie-Main',
        accountId: aQuick1,
        accountLabel: 'AWS-Quick-Slot-01 (Main)',
        ingressProtocol: 'anthropic_messages',
        publicModelId: 'claude-sonnet-4-6',
        upstreamModelId: 'smart',
        resolvedModelId: 'us.anthropic.claude-sonnet-4-6',
        isStream: true,
        httpStatus: 200,
        ttftMs: 398,
        durationMs: 3740,
        retryCount: 0,
        inputTokens: 11200,
        outputTokens: 1460,
        cacheReadTokens: 7800,
        cacheWriteTokens: 0,
        costUsd: 0.05784,
      },
    ];

    for (const s of sampleLogs) {
      this.requestLogs.push({
        id: this.nextLogId(),
        traceId: `trc_${crypto.randomBytes(6).toString('hex')}`,
        userId: s.userId!,
        apiKeyId: s.apiKeyId!,
        keyPrefix: s.keyPrefix!,
        providerId: s.providerId ?? null,
        providerName: s.providerName ?? null,
        accountId: s.accountId ?? null,
        accountLabel: s.accountLabel ?? null,
        ingressProtocol: s.ingressProtocol!,
        publicModelId: s.publicModelId!,
        upstreamModelId: s.upstreamModelId ?? null,
        resolvedModelId: s.resolvedModelId ?? null,
        isStream: Boolean(s.isStream),
        httpStatus: s.httpStatus!,
        ttftMs: s.ttftMs ?? null,
        durationMs: s.durationMs!,
        retryCount: s.retryCount ?? 0,
        inputTokens: s.inputTokens ?? 0,
        outputTokens: s.outputTokens ?? 0,
        cacheReadTokens: s.cacheReadTokens ?? 0,
        cacheWriteTokens: s.cacheWriteTokens ?? 0,
        costUsd: s.costUsd ?? 0,
        errorCode: s.errorCode ?? null,
        errorMessage: s.errorMessage ?? null,
        clientIp: '127.0.0.1',
        createdAt: iso(s.offsetMin),
      });
    }

    this.transactions.push(
      {
        id: '60000000-0000-4000-8000-000000000001',
        userId: adminId,
        type: 'admin_adjust',
        amount: 518.425,
        balanceAfter: 518.425,
        refTraceId: null,
        note: 'Initial platform admin credit allocation',
        operatorId: adminId,
        createdAt: iso(1440),
      },
      {
        id: '60000000-0000-4000-8000-000000000002',
        userId: devId,
        type: 'redeem',
        amount: 25.0,
        balanceAfter: 25.0,
        refTraceId: null,
        note: 'Redeemed starter voucher HFI-DEMO-****-0001',
        operatorId: null,
        createdAt: iso(700),
      },
    );

    const demoCode = 'HFI-DEMO-2026-0001';
    this.redemptionCodes.push({
      id: '70000000-0000-4000-8000-000000000001',
      codeHash: sha256Hex(demoCode),
      codePrefix: 'HFI-DEMO...0001',
      rawCodeHint: demoCode,
      creditAmount: 20.0,
      maxUses: 10,
      usedCount: 1,
      expiresAt: new Date(now + 90 * 86_400_000).toISOString(),
      createdBy: adminId,
      createdAt: iso(1400),
    });

    this.emailLogs.push(
      {
        id: '80000000-0000-4000-8000-000000000001',
        toEmail: 'dev@hfi.local',
        templateKey: 'verify_register',
        subject: `[${DEFAULT_PLATFORM_NAME}] 注册邮箱验证码`,
        status: 'dev_preview',
        providerMessageId: null,
        errorMessage: null,
        createdAt: iso(720),
      },
      {
        id: '80000000-0000-4000-8000-000000000002',
        toEmail: 'admin@hfi.local',
        templateKey: 'security_alert',
        subject: `[${DEFAULT_PLATFORM_NAME}] 安全通知：检测到新的密钥或凭据变更`,
        status: 'dev_preview',
        providerMessageId: null,
        errorMessage: null,
        createdAt: iso(180),
      },
      {
        id: '80000000-0000-4000-8000-000000000003',
        toEmail: 'admin@hfi.local',
        templateKey: 'smtp_test',
        subject: `[${DEFAULT_PLATFORM_NAME}] SMTP 发信配置测试成功`,
        status: 'dev_preview',
        providerMessageId: null,
        errorMessage: null,
        createdAt: iso(60),
      },
    );

    this.auditLogs.push(
      {
        id: this.nextAuditId(),
        actorId: adminId,
        actorEmail: 'admin@hfi.local',
        action: 'routing_rule.bootstrap',
        targetType: 'routing_rule',
        targetId: 'claude-sonnet-4-6',
        diffSummary: { primary: 'Linux-Magpie-Main', fallback: 'AWS-Quick-BuiltIn-Simulator' },
        ipAddress: '127.0.0.1',
        createdAt: iso(900),
      },
      {
        id: this.nextAuditId(),
        actorId: adminId,
        actorEmail: 'admin@hfi.local',
        action: 'account.cooldown_auto',
        targetType: 'upstream_account',
        targetId: aQuick3,
        diffSummary: { reason: 'HTTP 429 Retry-After=240s', maxConcurrency: 2 },
        ipAddress: '127.0.0.1',
        createdAt: iso(23),
      },
      {
        id: this.nextAuditId(),
        actorId: adminId,
        actorEmail: 'admin@hfi.local',
        action: 'provider.bootstrap',
        targetType: 'upstream_provider',
        targetId: pMagpie,
        diffSummary: { kind: 'magpie_gateway', baseUrl: env.DEFAULT_MAGPIE_URL },
        ipAddress: '127.0.0.1',
        createdAt: iso(1400),
      },
    );
  }
}

export const store = new PlatformStore();
