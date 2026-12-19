import { z } from 'zod';
import { ADAPTER_KINDS, DEFAULT_PLATFORM_NAME, EMAIL_TEMPLATE_KEYS, ROLES } from './constants.js';

export const userRoleSchema = z.enum(ROLES);
export const adapterKindSchema = z.enum(ADAPTER_KINDS);
export const emailTemplateKeySchema = z.enum(EMAIL_TEMPLATE_KEYS);

export function isSchoolEmail(email: string) {
  return /^[^@\s]+@gdhfi\.com$/i.test(email.trim());
}

export const sendCodeSchema = z.object({
  email: z.string().trim().email('请输入有效邮箱地址'),
  purpose: z.enum(['register', 'reset_password']).default('register'),
});

export const registerSchema = z.object({
  email: z.string().trim().email('请输入有效邮箱地址'),
  username: z
    .string()
    .trim()
    .min(2, '用户名至少 2 位')
    .max(32, '用户名最多 32 位')
    .regex(/^[a-zA-Z0-9_-]+$/, '仅支持字母、数字、下划线或连字符'),
  password: z.string().min(8, '密码至少 8 位').max(128),
  code: z.string().trim().regex(/^\d{6}$/, '请输入 6 位数字验证码').optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, '请输入邮箱或用户名'),
  password: z.string().min(1, '请输入密码'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('请输入有效邮箱地址'),
  code: z.string().trim().regex(/^\d{6}$/, '请输入 6 位数字验证码'),
  newPassword: z.string().min(8, '新密码至少 8 位').max(128),
});

export const createApiKeySchema = z.object({
  name: z.string().trim().min(1, '请输入密钥备注名称').max(80),
  rpmLimit: z.number().int().positive().max(100000).default(60),
  tpmLimit: z.number().int().positive().max(100000000).default(300000),
  allowedModels: z.array(z.string().trim().min(1)).default([]),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const updateApiKeySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  rpmLimit: z.number().int().positive().max(100000).optional(),
  tpmLimit: z.number().int().positive().max(100000000).optional(),
  allowedModels: z.array(z.string().trim().min(1)).optional(),
});

export const adapterConfigSchema = z
  .object({
    passMagpieSession: z.boolean().default(true),
    stripTemperature: z.boolean().default(true),
    defaultEffort: z.enum(['off', 'low', 'medium', 'high', 'max']).default('medium'),
    timeoutMs: z.number().int().min(3000).max(300000).default(120000),
    anthropicVersion: z.string().default('2023-06-01'),
    customHeaders: z.record(z.string()).optional(),
  })
  .partial();

export const createProviderSchema = z.object({
  name: z.string().trim().min(1, '请输入提供商名称').max(80),
  kind: adapterKindSchema,
  baseUrl: z.string().trim().min(1, '请输入 Base URL'),
  adminUrl: z.string().trim().optional().or(z.literal('')),
  authMode: z.enum(['bearer', 'x-api-key', 'custom_header', 'none']).default('bearer'),
  secret: z.string().default(''),
  adapterConfig: adapterConfigSchema.default({}),
});

export const updateProviderSchema = createProviderSchema.partial().extend({
  status: z.enum(['active', 'disabled']).optional(),
});

export const createAccountSchema = z.object({
  providerId: z.string().uuid().or(z.string().min(1)),
  label: z.string().trim().min(1, '请输入账号备注').max(80),
  credential: z.string().default(''),
  weight: z.number().int().min(1).max(1000).default(100),
  priority: z.number().int().min(1).max(999).default(10),
  maxConcurrency: z.number().int().min(1).max(200).default(2),
  rpmLimit: z.number().int().positive().nullable().optional(),
  note: z.string().max(240).optional(),
});

export const updateAccountSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  credential: z.string().optional(),
  weight: z.number().int().min(1).max(1000).optional(),
  priority: z.number().int().min(1).max(999).optional(),
  maxConcurrency: z.number().int().min(1).max(200).optional(),
  healthStatus: z.enum(['healthy', 'cooldown', 'exhausted', 'disabled']).optional(),
  note: z.string().max(240).optional(),
});

export const upsertModelSchema = z.object({
  publicModelId: z.string().trim().min(1).max(128),
  displayName: z.string().trim().min(1).max(128),
  inputPricePer1m: z.number().nonnegative(),
  outputPricePer1m: z.number().nonnegative(),
  cacheReadPricePer1m: z.number().nonnegative().default(0),
  cacheWritePricePer1m: z.number().nonnegative().default(0),
  contextWindow: z.number().int().positive().default(200000),
  capabilities: z.array(z.string()).default(['chat', 'streaming']),
  enabled: z.boolean().default(true),
  description: z.string().max(240).default(''),
});

export const createRoutingRuleSchema = z.object({
  publicModelId: z.string().trim().min(1),
  providerId: z.string().min(1),
  upstreamModelId: z.string().trim().min(1),
  strategy: z.enum(['least_inflight', 'priority', 'weighted_rr']).default('least_inflight'),
  priority: z.number().int().min(1).max(999).default(10),
  weight: z.number().int().min(1).max(1000).default(100),
  isFallback: z.boolean().default(false),
  enabled: z.boolean().default(true),
});

export const adjustCreditSchema = z.object({
  amount: z.number().refine((v) => v !== 0, '调额数量不能为 0'),
  note: z.string().trim().min(1, '请填写调额说明').max(200),
});

export const createRedemptionCodesSchema = z.object({
  count: z.number().int().min(1).max(100).default(5),
  creditAmount: z.number().positive('面值必须大于 0').max(100000),
  maxUses: z.number().int().min(1).max(1000).default(1),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export const redeemCodeSchema = z.object({
  code: z.string().trim().min(6, '请输入完整兑换码'),
});

export const smtpConfigSchema = z.object({
  enabled: z.boolean().default(false),
  host: z.string().trim().default(''),
  port: z.number().int().min(1).max(65535).default(465),
  secure: z.boolean().default(true),
  user: z.string().trim().default(''),
  pass: z.string().optional(),
  fromName: z.string().trim().min(1).max(80).default(DEFAULT_PLATFORM_NAME),
  fromEmail: z.string().trim().email('发件人邮箱格式不正确').or(z.literal('noreply@hfi.local')),
});

export const testSmtpSchema = z.object({
  toEmail: z.string().trim().email('请输入有效测试收件箱'),
});

export const systemSettingsSchema = z.object({
  platformName: z.string().trim().min(1).max(80),
  allowRegistration: z.boolean(),
  requireEmailVerification: z.boolean(),
  defaultUserCredit: z.number().nonnegative(),
  logRetentionDays: z.number().int().min(1).max(3650),
  storePromptContent: z.boolean(),
});

export const playgroundChatSchema = z.object({
  model: z.string().trim().min(1),
  courseId: z.string().min(1).max(100).optional(),
  courseLanguage: z.enum(['zh', 'en']).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string().min(1),
      }),
    )
    .min(1),
  reasoningEffort: z.enum(['off', 'low', 'medium', 'high', 'max']).default('medium'),
  stream: z.boolean().default(true),
  sessionId: z.string().optional(),
});

export type SendCodeInput = z.infer<typeof sendCodeSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
export type UpdateApiKeyInput = z.infer<typeof updateApiKeySchema>;
export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type UpsertModelInput = z.infer<typeof upsertModelSchema>;
export type CreateRoutingRuleInput = z.infer<typeof createRoutingRuleSchema>;
export type SmtpConfigInput = z.infer<typeof smtpConfigSchema>;
export type SystemSettingsInput = z.infer<typeof systemSettingsSchema>;

export interface ApiMeta {
  page?: number;
  pageSize?: number;
  total?: number;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
    traceId?: string;
    details?: unknown;
  };
}

export interface PublicUser {
  nickname?: string;
  avatar?: string;
  id: string;
  email: string;
  username: string;
  role: z.infer<typeof userRoleSchema>;
  status: 'active' | 'suspended';
  creditBalance: number;
  totalConsumed: number;
  emailVerifiedAt: string | null;
  createdAt: string;
}
