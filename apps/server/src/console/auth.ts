import crypto from 'node:crypto';
import { z } from 'zod';
import { bodyLimit } from 'hono/body-limit';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  HFI_ERROR_CODES,
  loginSchema,
  isSchoolEmail,
  registerSchema,
  resetPasswordSchema,
  sendCodeSchema,
} from '@hfi/shared';
import { store, toPublicUser } from '../db/store.js';
import { mailService } from '../mail/smtp.js';
import { runtimeStore } from '../runtime/store.js';
import {
  generateOtpCode,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../security/hash.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../security/jwt.js';
import {
  clientIpOf,
  jsonErr,
  jsonOk,
  requireAuth,
  requireRole,
  recordAudit,
  type AuthContextVariables,
} from './middleware.js';

const REFRESH_COOKIE = 'hfi_refresh_token';

export const authRouter = new Hono<{ Variables: AuthContextVariables }>();

authRouter.get('/auth/public-config', (c) => {
  return jsonOk(c, {
    platformName: store.systemSettings.platformName,
    allowRegistration: store.systemSettings.allowRegistration,
    requireEmailVerification: store.systemSettings.requireEmailVerification,
    smtpEnabled: store.smtpConfig.enabled && Boolean(store.smtpConfig.host),
  });
});

authRouter.post('/auth/send-code', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = sendCodeSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid email');
  }

  const email = parsed.data.email.toLowerCase();
  if (parsed.data.purpose === 'register' && !isSchoolEmail(email)) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '仅支持 @gdhfi.com 邮箱注册');
  }
  const ip = clientIpOf(c);

  if (parsed.data.purpose === 'register' && !store.systemSettings.allowRegistration) {
    return jsonErr(c, 403, HFI_ERROR_CODES.REGISTRATION_DISABLED, '系统当前已关闭自助注册');
  }

  const existing = store.users.find((u) => u.email.toLowerCase() === email);
  if (parsed.data.purpose === 'register' && existing) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '该邮箱已被注册');
  }
  if (parsed.data.purpose === 'reset_password' && !existing) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '未找到该邮箱对应的账号');
  }

  const rate = await runtimeStore.checkAndSetEmailCooldown(email, ip);
  if (!rate.allowed) {
    return jsonErr(
      c,
      429,
      HFI_ERROR_CODES.MAIL_COOLDOWN,
      `发送过于频繁，请 ${rate.retryAfterSec} 秒后再试`,
    );
  }

  const code = generateOtpCode();
  const expiresAt = Date.now() + 10 * 60_000;
  store.emailCodes.unshift({
    id: crypto.randomUUID(),
    email,
    purpose: parsed.data.purpose,
    codeHash: sha256Hex(`${email}:${parsed.data.purpose}:${code}`),
    expiresAt,
    attempts: 0,
    consumedAt: null,
    ipAddress: ip,
    createdAt: new Date().toISOString(),
  });

  const mailResult = await mailService.sendTemplate({
    language: c.req.header('Accept-Language'),
    toEmail: email,
    templateKey: parsed.data.purpose === 'reset_password' ? 'reset_password' : 'verify_register',
    vars: {
      email,
      code,
      expiresMinutes: 10,
      timestamp: new Date().toISOString(),
    },
  });

  if (mailResult.status === 'failed') {
    return jsonErr(c, 502, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY, '邮件发送失败，请稍后重试');
  }

  return jsonOk(c, {
    sent: true,
    deliveryMode: mailResult.status,
    expiresInSeconds: 600,
    ...(mailResult.status === 'dev_preview' ? { devPreviewCode: code } : {}),
  });
});

function verifyAndConsumeOtp(email: string, purpose: 'register' | 'reset_password', code: string): string | null {
  const normalized = email.toLowerCase();
  const record = store.emailCodes.find(
    (item) => item.email === normalized && item.purpose === purpose && item.consumedAt === null,
  );
  if (!record) {
    return '请先获取邮箱验证码';
  }
  if (record.expiresAt < Date.now()) {
    return '验证码已过期，请重新发送';
  }
  if (record.attempts >= 5) {
    return '验证码尝试次数过多，请重新获取';
  }
  const expectedHash = sha256Hex(`${normalized}:${purpose}:${code}`);
  if (record.codeHash !== expectedHash) {
    record.attempts += 1;
    return '验证码不正确';
  }
  record.consumedAt = Date.now();
  return null;
}

async function issueSessionResponse(c: Parameters<typeof jsonOk>[0], user: (typeof store.users)[number], status = 200) {
  const sid = crypto.randomUUID();
  const refreshToken = await signRefreshToken({ sub: user.id, sid });
  store.sessions.push({
    id: sid,
    userId: user.id,
    refreshTokenHash: sha256Hex(refreshToken),
    expiresAt: Date.now() + 14 * 86_400_000,
    revokedAt: null,
  });

  setCookie(c, REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.req.url.startsWith('https:') || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 14 * 86400,
  });

  const accessToken = await signAccessToken({
    sub: user.id,
    role: user.role,
    email: user.email,
    username: user.username,
  });

  return jsonOk(
    c,
    {
      accessToken,
      user: toPublicUser(user),
    },
    undefined,
    status,
  );
}

authRouter.post('/auth/register', async (c) => {
  if (!store.systemSettings.allowRegistration) {
    return jsonErr(c, 403, HFI_ERROR_CODES.REGISTRATION_DISABLED, '系统当前未开放自助注册');
  }

  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? '注册参数错误');
  }

  const email = parsed.data.email.toLowerCase();
  if (!isSchoolEmail(email)) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '仅支持 @gdhfi.com 邮箱注册');
  const username = parsed.data.username;

  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '该邮箱已被注册');
  }
  if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '用户名已存在');
  }

  if (store.systemSettings.requireEmailVerification) {
    if (!parsed.data.code) {
      return jsonErr(c, 400, HFI_ERROR_CODES.INVALID_OTP, '请输入 6 位邮箱验证码');
    }
    const err = verifyAndConsumeOtp(email, 'register', parsed.data.code);
    if (err) {
      return jsonErr(c, 400, HFI_ERROR_CODES.INVALID_OTP, err);
    }
  }

  const user = createUser(email, username, parsed.data.password, store.systemSettings.requireEmailVerification, null);
  return issueSessionResponse(c, user, 201);
});

function createUser(email: string, username: string, password: string, verified: boolean, operatorId: string | null) {
  const nowIso = new Date().toISOString();
  const initialCredit = store.systemSettings.defaultUserCredit;
  const user = {
    id: crypto.randomUUID(),
    email,
    username,
    passwordHash: hashPassword(password),
    role: 'user' as const,
    status: 'active' as const,
    creditBalance: initialCredit,
    totalConsumed: 0,
    emailVerifiedAt: verified ? nowIso : null,
    createdAt: nowIso,
  };
  store.users.push(user);

  if (initialCredit > 0) {
    store.transactions.unshift({
      id: crypto.randomUUID(),
      userId: user.id,
      type: 'admin_adjust',
      amount: initialCredit,
      balanceAfter: initialCredit,
      refTraceId: null,
      note: '新用户注册赠送体验额度',
      operatorId,
      createdAt: nowIso,
    });
  }

  return user;
}

const adminCreateUser = registerSchema.pick({ email: true, password: true }).strict();

authRouter.post('/admin/users', requireAuth, requireRole('super_admin'), async c => {
  const parsed = adminCreateUser.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请输入有效邮箱和 8 至 128 位密码');
  const email = parsed.data.email.toLowerCase();
  if (store.users.some(u => u.email.toLowerCase() === email)) {
    return jsonErr(c, 409, HFI_ERROR_CODES.VALIDATION_ERROR, '该邮箱已被注册');
  }
  const names = new Set(store.users.map(u => u.username.toLowerCase()));
  const base = email.split('@')[0].replace(/[^a-z0-9_-]/g, '_').slice(0, 22);
  let username = base.length >= 2 ? base : 'user_' + base;
  while (names.has(username)) username = base + '_' + crypto.randomUUID().slice(0, 8);
  const actor = c.get('user');
  const user = createUser(email, username, parsed.data.password, false, actor.id);
  recordAudit(c, actor, 'user.create', 'user', user.id, { role: user.role });
  return jsonOk(c, toPublicUser(user), undefined, 201);
});

authRouter.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? '登录参数错误');
  }

  const id = parsed.data.identifier.toLowerCase();
  const user = store.users.find(
    (u) => u.email.toLowerCase() === id || u.username.toLowerCase() === id,
  );
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, '邮箱/用户名或密码错误');
  }
  if (user.status !== 'active') {
    return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '该账号已被停用');
  }

  return issueSessionResponse(c, user, 200);
});

authRouter.post('/auth/forgot-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = sendCodeSchema.safeParse({ ...body, purpose: 'reset_password' });
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? '无效邮箱');
  }
  const email = parsed.data.email.toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '未找到该邮箱对应的账号');
  }
  const rate = await runtimeStore.checkAndSetEmailCooldown(email, clientIpOf(c));
  if (!rate.allowed) {
    return jsonErr(c, 429, HFI_ERROR_CODES.MAIL_COOLDOWN, `请 ${rate.retryAfterSec} 秒后再试`);
  }
  const code = generateOtpCode();
  store.emailCodes.unshift({
    id: crypto.randomUUID(),
    email,
    purpose: 'reset_password',
    codeHash: sha256Hex(`${email}:reset_password:${code}`),
    expiresAt: Date.now() + 10 * 60_000,
    attempts: 0,
    consumedAt: null,
    ipAddress: clientIpOf(c),
    createdAt: new Date().toISOString(),
  });
  const mailResult = await mailService.sendTemplate({
    language: c.req.header('Accept-Language'),
    toEmail: email,
    templateKey: 'reset_password',
    vars: { email, code, expiresMinutes: 10, timestamp: new Date().toISOString() },
  });
  return jsonOk(c, {
    sent: mailResult.status !== 'failed',
    deliveryMode: mailResult.status,
    ...(mailResult.status === 'dev_preview' ? { devPreviewCode: code } : {}),
  });
});

authRouter.post('/auth/reset-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? '参数无效');
  }
  const email = parsed.data.email.toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '用户不存在');
  }
  const otpErr = verifyAndConsumeOtp(email, 'reset_password', parsed.data.code);
  if (otpErr) {
    return jsonErr(c, 400, HFI_ERROR_CODES.INVALID_OTP, otpErr);
  }
  user.passwordHash = hashPassword(parsed.data.newPassword);
  for (const s of store.sessions) {
    if (s.userId === user.id && s.revokedAt === null) s.revokedAt = Date.now();
  }
  await mailService.sendTemplate({
    language: c.req.header('Accept-Language'),
    toEmail: user.email,
    templateKey: 'security_alert',
    vars: { email: user.email, detail: c.req.header('Accept-Language')?.startsWith('en') ? 'Password reset by email' : '登录密码已通过邮箱验证码重置', timestamp: new Date().toISOString() },
  });
  return jsonOk(c, { reset: true });
});

authRouter.post('/auth/refresh', async (c) => {
  const raw = getCookie(c, REFRESH_COOKIE);
  if (!raw) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'No refresh cookie');
  }
  const claims = await verifyRefreshToken(raw);
  if (!claims) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'Invalid refresh token');
  }
  const session = store.sessions.find(
    (s) => s.id === claims.sid && s.userId === claims.sub && s.revokedAt === null && s.expiresAt > Date.now(),
  );
  if (!session || session.refreshTokenHash !== sha256Hex(raw)) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'Session expired or revoked');
  }
  const user = store.users.find((u) => u.id === claims.sub && u.status === 'active');
  if (!user) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'User unavailable');
  }
  session.revokedAt = Date.now();
  return issueSessionResponse(c, user, 200);
});

authRouter.post('/auth/logout', async (c) => {
  const raw = getCookie(c, REFRESH_COOKIE);
  if (raw) {
    const hash = sha256Hex(raw);
    const session = store.sessions.find((s) => s.refreshTokenHash === hash);
    if (session) session.revokedAt = Date.now();
  }
  deleteCookie(c, REFRESH_COOKIE, { path: '/' });
  return jsonOk(c, { loggedOut: true });
});

authRouter.get('/me', requireAuth, (c) => {
  const user = c.get('user');
  return jsonOk(c, toPublicUser(user));
});

const profileSchema = z.object({
  nickname: z.string().trim().max(32).regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]*$/u),
  avatar: z.union([z.literal(''), z.string().max(160000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)]),
}).strict();

authRouter.patch('/me/profile', requireAuth, bodyLimit({ maxSize: 170000 }), async c => {
  const result = profileSchema.safeParse(await c.req.json().catch(() => null));
  if (!result.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请检查昵称和头像');
  const user = c.get('user');
  user.nickname = result.data.nickname || undefined;
  user.avatar = result.data.avatar || undefined;
  return jsonOk(c, toPublicUser(user));
});
