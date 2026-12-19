import { Hono } from 'hono';
import {
  HFI_ERROR_CODES,
  smtpConfigSchema,
  systemSettingsSchema,
  testSmtpSchema,
} from '@hfi/shared';
import { store } from '../db/store.js';
import { mailService } from '../mail/smtp.js';
import { listEmailTemplatePreviews } from '../mail/templates.js';
import { encryptSecret } from '../security/crypto.js';
import {
  jsonErr,
  jsonOk,
  recordAudit,
  requireAuth,
  requireRole,
  type AuthContextVariables,
} from './middleware.js';

export const settingsRouter = new Hono<{ Variables: AuthContextVariables }>();

settingsRouter.use('/admin/settings*', requireAuth, requireRole('super_admin', 'admin'));
settingsRouter.use('/admin/audit-logs*', requireAuth, requireRole('super_admin', 'admin'));

settingsRouter.get('/admin/settings', (c) => {
  return jsonOk(c, store.systemSettings);
});

settingsRouter.patch('/admin/settings', requireRole('super_admin'), async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = systemSettingsSchema.partial().safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid settings');
  }
  store.systemSettings = { ...store.systemSettings, ...parsed.data };
  recordAudit(c, actor, 'settings.update', 'system_settings', 'global', parsed.data);
  return jsonOk(c, store.systemSettings);
});

settingsRouter.get('/admin/settings/smtp', (c) => {
  const cfg = store.smtpConfig;
  return jsonOk(c, {
    enabled: cfg.enabled,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    hasPassword: Boolean(cfg.passEncrypted),
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
  });
});

settingsRouter.patch('/admin/settings/smtp', requireRole('super_admin'), async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = smtpConfigSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid SMTP config');
  }

  store.smtpConfig = {
    enabled: parsed.data.enabled,
    host: parsed.data.host,
    port: parsed.data.port,
    secure: parsed.data.secure,
    user: parsed.data.user,
    passEncrypted:
      parsed.data.pass && parsed.data.pass.trim().length > 0
        ? encryptSecret(parsed.data.pass.trim())
        : store.smtpConfig.passEncrypted,
    fromName: parsed.data.fromName,
    fromEmail: parsed.data.fromEmail,
  };

  recordAudit(c, actor, 'settings.smtp_update', 'system_settings', 'smtp_config', {
    enabled: store.smtpConfig.enabled,
    host: store.smtpConfig.host,
    port: store.smtpConfig.port,
  });

  return jsonOk(c, {
    enabled: store.smtpConfig.enabled,
    host: store.smtpConfig.host,
    port: store.smtpConfig.port,
    secure: store.smtpConfig.secure,
    user: store.smtpConfig.user,
    hasPassword: Boolean(store.smtpConfig.passEncrypted),
    fromName: store.smtpConfig.fromName,
    fromEmail: store.smtpConfig.fromEmail,
  });
});

settingsRouter.post('/admin/settings/smtp/test', requireRole('super_admin'), async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = testSmtpSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'Invalid email');
  }

  const res = await mailService.sendTemplate({
    language: c.req.header('Accept-Language'),
    toEmail: parsed.data.toEmail,
    templateKey: 'smtp_test',
    vars: {
      email: parsed.data.toEmail,
      timestamp: new Date().toISOString(),
    },
  });

  recordAudit(c, actor, 'settings.smtp_test', 'email', parsed.data.toEmail, { status: res.status });
  if (res.status === 'failed') {
    return jsonErr(c, 502, HFI_ERROR_CODES.UPSTREAM_BAD_GATEWAY, `SMTP 测试失败：${res.error}`);
  }
  return jsonOk(c, res);
});

settingsRouter.get('/admin/settings/email-templates', (c) => {
  return jsonOk(c, listEmailTemplatePreviews(store.systemSettings.platformName, c.req.header('Accept-Language')?.startsWith('en') ? 'en' : 'zh-CN'));
});

settingsRouter.get('/admin/settings/email-logs', (c) => {
  return jsonOk(c, store.emailLogs.slice(0, 100));
});

settingsRouter.get('/admin/audit-logs', (c) => {
  return jsonOk(c, store.auditLogs.slice(0, 100));
});
