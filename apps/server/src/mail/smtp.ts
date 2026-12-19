import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import type { EmailTemplateKey } from '@hfi/shared';
import { store, type EmailLogRecord } from '../db/store.js';
import { decryptSecret } from '../security/crypto.js';
import { renderEmailTemplate } from './templates.js';

export interface SendTemplateMailParams {
  language?: string;
  toEmail: string;
  templateKey: EmailTemplateKey;
  vars?: Record<string, string | number | undefined>;
}

export interface SendTemplateMailResult {
  status: 'sent' | 'dev_preview' | 'failed';
  messageId: string | null;
  error?: string;
}

class MailService {
  async sendTemplate(params: SendTemplateMailParams): Promise<SendTemplateMailResult> {
    const rendered = renderEmailTemplate(params.templateKey, {
      language: params.language?.startsWith('en') ? 'en' : 'zh-CN',
      platformName: store.systemSettings.platformName,
      email: params.toEmail,
      ...params.vars,
    });

    const cfg = store.smtpConfig;
    const isConfigured = cfg.enabled && cfg.host.trim().length > 0;

    if (!isConfigured) {
      if (env.NODE_ENV === 'production') {
        return { status: 'failed', messageId: null, error: 'SMTP is not configured' };
      }
      const log: EmailLogRecord = {
        id: crypto.randomUUID(),
        toEmail: params.toEmail,
        templateKey: params.templateKey,
        subject: rendered.subject,
        status: 'dev_preview',
        providerMessageId: null,
        errorMessage: null,
        createdAt: new Date().toISOString(),
      };
      store.emailLogs.unshift(log);
      if (store.emailLogs.length > 200) store.emailLogs.length = 200;

      return { status: 'dev_preview', messageId: null };
    }

    try {
      const pass = cfg.passEncrypted ? decryptSecret(cfg.passEncrypted) : '';
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass } : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });

      const info = await transporter.sendMail({
        from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
        to: params.toEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      const log: EmailLogRecord = {
        id: crypto.randomUUID(),
        toEmail: params.toEmail,
        templateKey: params.templateKey,
        subject: rendered.subject,
        status: 'sent',
        providerMessageId: info.messageId ?? null,
        errorMessage: null,
        createdAt: new Date().toISOString(),
      };
      store.emailLogs.unshift(log);
      if (store.emailLogs.length > 200) store.emailLogs.length = 200;

      return { status: 'sent', messageId: info.messageId ?? null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'SMTP delivery failed';
      const log: EmailLogRecord = {
        id: crypto.randomUUID(),
        toEmail: params.toEmail,
        templateKey: params.templateKey,
        subject: rendered.subject,
        status: 'failed',
        providerMessageId: null,
        errorMessage: message,
        createdAt: new Date().toISOString(),
      };
      store.emailLogs.unshift(log);
      if (store.emailLogs.length > 200) store.emailLogs.length = 200;

      return { status: 'failed', messageId: null, error: message };
    }
  }
}

export const mailService = new MailService();
