import { DEFAULT_PLATFORM_NAME, type EmailTemplateKey } from '@hfi/shared';

export interface RenderedEmail {
  key: EmailTemplateKey;
  title: string;
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapLayout(params: {
  language?: string;
  platformName: string;
  heading: string;
  intro: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  const { platformName, heading, intro, bodyHtml, footerNote } = params;
  return `<!DOCTYPE html>
<html lang="${params.language === 'en' ? 'en' : 'zh-CN'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f6fb;color:#0b0b0c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid rgba(0,0,0,0.08);border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:32px 26px 0;">
              <div style="margin-bottom:26px;font-size:22px;line-height:32px;font-weight:800;letter-spacing:-.6px;color:#2464ef;">${escapeHtml(platformName)}</div>
              <h1 style="margin:8px 0 6px;font-size:23px;line-height:1.35;font-weight:700;color:#0b0b0c;">${escapeHtml(heading)}</h1>
              <p style="margin:0;font-size:15px;line-height:1.65;color:#515d70;overflow-wrap:anywhere;">${escapeHtml(intro)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 26px 28px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 26px;background-color:#fafbfe;border-top:1px solid rgba(0,0,0,0.06);font-size:12px;line-height:1.5;color:#6e6e75;">
              ${escapeHtml(footerNote)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailTemplate(
  key: EmailTemplateKey,
  vars: Record<string, string | number | undefined> = {},
): RenderedEmail {
  const platformName = String(vars.platformName ?? DEFAULT_PLATFORM_NAME);
  const code = String(vars.code ?? '482910');
  const email = String(vars.email ?? 'developer@hfi.local');
  const expiresMinutes = String(vars.expiresMinutes ?? '10');
  const detail = String(vars.detail ?? 'sk-hfi-4f8a...e91b');
  const balance = String(vars.balance ?? '$1.20');
  const timestamp = String(vars.timestamp ?? new Date().toISOString());

  if (key === 'verify_register' || key === 'reset_password') {
    const en = vars.language === 'en';
    const reset = key === 'reset_password';
    const title = en ? (reset ? 'Reset your password' : 'Verify your email')
      : (reset ? '重置登录密码' : '验证你的学校邮箱');
    const intro = en ? `Enter this code to ${reset ? 'reset the password for' : 'finish signing up with'} ${email}.`
      : `请在${reset ? '重置密码' : '注册'}页面输入下方验证码，确认你正在使用 ${email}。`;
    const expiry = en ? `Valid for ${expiresMinutes} minutes` : `${expiresMinutes} 分钟内有效`;
    const footerNote = en ? 'Never share this code. If you didn’t request it, you can ignore this email.'
      : '请勿将验证码告诉任何人。如果你没有发起此操作，请忽略这封邮件。';
    const html = wrapLayout({ platformName, language: en ? 'en' : 'zh-CN', heading: title, intro, footerNote,
      bodyHtml: `<div style="background:#edf3ff;border-radius:14px;padding:21px 4px 17px;text-align:center;">
        <div dir="ltr" style="font:700 32px/1.25 Menlo,Consolas,monospace;letter-spacing:5px;padding-left:5px;color:#164fc9;white-space:nowrap;">${escapeHtml(code)}</div>
        <div style="font-size:13px;line-height:20px;color:#516688;margin-top:8px;">${escapeHtml(expiry)}</div>
      </div>` });
    return { key, title, subject: `[${platformName}] ${title}`, html,
      text: [platformName, title, intro, code, expiry, footerNote].join('\n\n') };
  }

  if (vars.language === 'en') {
    const [title, intro, value, footerNote] = {
      security_alert: ['Account security update', `A security change was made to ${email}.`, detail, 'Review your account if you didn’t make this change.'],
      quota_alert: ['Low balance', `Remaining balance for ${email}`, balance, 'Redeem a code on the Balance page to add credit.'],
      smtp_test: ['Test email', `Your SMTP server delivered this email to ${email}.`, timestamp, 'Mail delivery is working.'],
    }[key];
    const html = wrapLayout({platformName, language:'en', heading:title, intro,
      bodyHtml:`<div style="font-size:22px;overflow-wrap:anywhere">${escapeHtml(value)}</div>`,footerNote});
    return {key, title, subject:`[${platformName}] ${title}`, html, text:[platformName,title,intro,value,footerNote].join('\n\n')};
  }

  switch (key) {
    case 'security_alert': {
      const subject = `[${platformName}] 安全通知：检测到新的密钥或凭据变更`;
      const html = wrapLayout({
        platformName,
        heading: 'API Key 或安全设置发生变更',
        intro: `账号 ${email} 刚完成了敏感操作，以下是本次变更摘要。`,
        bodyHtml: `
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f6f7;border-radius:12px;padding:14px 16px;font-size:13px;">
            <tr><td style="color:#66666e;padding:4px 0;">变更对象</td><td align="right" style="font-family:ui-monospace,Menlo,monospace;color:#0b0b0c;">${escapeHtml(detail)}</td></tr>
            <tr><td style="color:#66666e;padding:4px 0;">触发时间</td><td align="right" style="font-family:ui-monospace,Menlo,monospace;color:#0b0b0c;">${escapeHtml(timestamp)}</td></tr>
          </table>
        `,
        footerNote: '若非本人操作，请立即登录控制台吊销相关 API Key。',
      });
      const text = `${platformName} 安全通知\n账号: ${email}\n变更对象: ${detail}\n时间: ${timestamp}`;
      return { key, title: '密钥与安全变更通知', subject, html, text };
    }

    case 'quota_alert': {
      const subject = `[${platformName}] 额度预警：剩余余额 ${balance}`;
      const html = wrapLayout({
        platformName,
        heading: '可用额度即将耗尽',
        intro: `账号 ${email} 当前剩余可用余额已低于预警阈值，为避免 Claude Code / Codex 中断，请及时充值或核销兑换码。`,
        bodyHtml: `
          <div style="background:#fff7ed;border:1px solid rgba(149,79,0,0.18);border-radius:12px;padding:16px 18px;">
            <div style="font-size:12px;color:#954f00;">当前可用余额</div>
            <div style="font-family:ui-monospace,Menlo,monospace;font-size:26px;font-weight:700;color:#0b0b0c;margin-top:4px;">${escapeHtml(balance)}</div>
          </div>
        `,
        footerNote: '你可以在控制台“额度与兑换”页面输入兑换码或联系管理员调整配额。',
      });
      const text = `${platformName} 额度提醒\n账号: ${email}\n当前余额: ${balance}`;
      return { key, title: '额度耗尽预警', subject, html, text };
    }

    case 'smtp_test': {
      const subject = `[${platformName}] SMTP 发信配置测试成功`;
      const html = wrapLayout({
        platformName,
        heading: 'SMTP 邮件服务连通正常',
        intro: `当你收到这封测试邮件时，说明 ${platformName} 后台配置的 SMTP 服务器、TLS 握手及发件人身份已工作正常。`,
        bodyHtml: `
          <div style="background:#ecfdf5;border:1px solid rgba(0,112,68,0.18);border-radius:12px;padding:14px 16px;font-size:13px;color:#007044;">
            发信测试通过 · 收件箱：${escapeHtml(email)} · 时间：${escapeHtml(timestamp)}
          </div>
        `,
        footerNote: '注册验证码与密码重置邮件将直接使用此 SMTP 通道投递。',
      });
      const text = `${platformName} SMTP 发信配置测试成功\n收件箱: ${email}\n时间: ${timestamp}`;
      return { key, title: 'SMTP 连通测试邮件', subject, html, text };
    }
  }
}

export function listEmailTemplatePreviews(platformName: string = DEFAULT_PLATFORM_NAME, language = 'zh-CN'): RenderedEmail[] {
  const keys: EmailTemplateKey[] = [
    'verify_register',
    'reset_password',
    'security_alert',
    'quota_alert',
    'smtp_test',
  ];
  return keys.map((key) =>
    renderEmailTemplate(key, {
      language,
      platformName,
      code: '739204',
      email: 'dev@hfi.local',
      expiresMinutes: 10,
      detail: 'sk-hfi-demo...0001',
      balance: '$1.85',
      timestamp: '2026-12-12 16:40:00 UTC',
    }),
  );
}
