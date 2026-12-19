import { language, t } from '@/lib/locale';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { CopyIcon } from '@hugeicons/core-free-icons';
import type { EmailTemplateKey, SystemSettingsInput } from '@hfi/shared';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassActionButton, GlassButton } from '@/components/liquid-glass';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { PlatformInput } from '@/components/ui/PlatformInput';
import { toast } from '@/components/liquid-glass/glass-toast';
import { PageHeader, Panel, StatusPill } from '@/components/ui/Panel';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/lib/theme';

interface SmtpSettingsView {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
}

interface EmailTemplatePreview {
  key: EmailTemplateKey;
  title: string;
  subject: string;
  html: string;
  text: string;
}

interface EmailLogItem {
  id: string;
  toEmail: string;
  templateKey: string;
  subject: string;
  status: 'sent' | 'dev_preview' | 'failed';
  errorMessage: string | null;
  createdAt: string;
}

interface AuditLogItem {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  diffSummary: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

const smtpPresets = () => [
  { label: 'Resend', host: 'smtp.resend.com', port: '465', secure: true, user: 'resend' },
  { label: t("QQ 邮箱"), host: 'smtp.qq.com', port: '465', secure: true, user: '' },
  { label: 'Gmail', host: 'smtp.gmail.com', port: '465', secure: true, user: '' },
  { label: t("阿里云 DirectMail"), host: 'smtpdm.aliyun.com', port: '465', secure: true, user: '' },
];

export function SettingsPage() {
  const qc = useQueryClient();
  const [theme] = useTheme();
  const [tab, setTab] = useState<'smtp' | 'templates' | 'mail_logs' | 'general' | 'audit'>('general');
  const [testing, setTesting] = useState(false);

  const smtpQuery = useQuery({
    queryKey: ['admin-smtp'],
    queryFn: () => apiRequest<SmtpSettingsView>('/api/v1/admin/settings/smtp'),
  });

  const templatesQuery = useQuery({
    queryKey: ['admin-email-templates', language],
    enabled: tab === 'templates',
    queryFn: () => apiRequest<EmailTemplatePreview[]>('/api/v1/admin/settings/email-templates'),
  });

  const mailLogsQuery = useQuery({
    queryKey: ['admin-email-logs'],
    enabled: tab === 'mail_logs',
    queryFn: () => apiRequest<EmailLogItem[]>('/api/v1/admin/settings/email-logs'),
  });

  const generalQuery = useQuery({
    queryKey: ['admin-general-settings'],
    queryFn: () => apiRequest<SystemSettingsInput>('/api/v1/admin/settings'),
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    enabled: tab === 'audit',
    queryFn: () => apiRequest<AuditLogItem[]>('/api/v1/admin/audit-logs'),
  });

  const [smtpForm, setSmtpForm] = useState({
    enabled: false,
    host: '',
    port: '465',
    secure: true,
    user: '',
    pass: '',
    fromName: 'HiFive',
    fromEmail: 'noreply@hfi.local',
  });
  const [testEmail, setTestEmail] = useState('');
  const [activeTemplate, setActiveTemplate] = useState<EmailTemplateKey>('verify_register');
  const [previewMode, setPreviewMode] = useState<'html' | 'text'>('html');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const [generalForm, setGeneralForm] = useState<SystemSettingsInput>({
    platformName: 'HiFive',
    allowRegistration: true,
    requireEmailVerification: true,
    defaultUserCredit: 5,
    logRetentionDays: 90,
    storePromptContent: false,
  });

  useEffect(() => {
    const s = smtpQuery.data?.data;
    if (s) {
      setSmtpForm((prev) => ({
        ...prev,
        enabled: s.enabled,
        host: s.host,
        port: String(s.port),
        secure: s.secure,
        user: s.user,
        fromName: s.fromName,
        fromEmail: s.fromEmail,
      }));
    }
  }, [smtpQuery.data]);

  useEffect(() => {
    const g = generalQuery.data?.data;
    if (g) setGeneralForm(g);
  }, [generalQuery.data]);

  const handleSaveSmtp = async () => {
    await apiRequest('/api/v1/admin/settings/smtp', {
      method: 'PATCH',
      body: JSON.stringify({
        enabled: smtpForm.enabled,
        host: smtpForm.host.trim(),
        port: Number(smtpForm.port) || 465,
        secure: smtpForm.secure,
        user: smtpForm.user.trim(),
        ...(smtpForm.pass.trim() ? { pass: smtpForm.pass.trim() } : {}),
        fromName: smtpForm.fromName.trim(),
        fromEmail: smtpForm.fromEmail.trim(),
      }),
    });
    setSmtpForm((prev) => ({ ...prev, pass: '' }));
    toast({ title: t("SMTP 配置已保存"), description: t("发信密码已使用 AES-256-GCM 加密存储") });
    void qc.invalidateQueries({ queryKey: ['admin-smtp'] });
  };

  const handleTestSmtp = async () => {
    const res = await apiRequest<{ status: string }>('/api/v1/admin/settings/smtp/test', {
      method: 'POST',
      body: JSON.stringify({ toEmail: testEmail.trim() }),
    });
    toast({
      title: res.data.status === 'sent' ? t("测试邮件已发出") : t("已生成 dev_preview 测试记录"),
      description: t("收件箱：{0}", testEmail.trim()),
    });
    void qc.invalidateQueries({ queryKey: ['admin-email-logs'] });
  };

  const handleSaveGeneral = async () => {
    await apiRequest('/api/v1/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(generalForm),
    });
    toast({ title: t("系统常规设置已更新") });
    void qc.invalidateQueries({ queryKey: ['admin-general-settings'] });
  };

  const templates = templatesQuery.data?.data ?? [];
  const currentTemplate = templates.find((t) => t.key === activeTemplate) ?? templates[0];
  const activeQuery = { general: generalQuery, smtp: smtpQuery, templates: templatesQuery, mail_logs: mailLogsQuery, audit: auditQuery }[tab];

  return (
    <div>
      <PageHeader
        title={t("系统设置")}
        actions={
          <PlatformTabs
            aria-label={t("设置板块")}
            className="max-[440px]:[&_[role=radio]]:px-1 max-[440px]:[&_[role=radio]]:text-xs"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: 'general', label: t("常规") },
              { value: 'smtp', label: t("发信") },
              { value: 'templates', label: t("模板") },
              { value: 'mail_logs', label: t("投递") },
              { value: 'audit', label: t("审计") },
            ]}
          />
        }
      />

      {activeQuery.isError ? (
        <p role="alert" className="py-5 text-sm text-[var(--status-err)]">
          {t('设置加载失败')}
          <button className="ml-3 cursor-pointer text-brand" onClick={() => void activeQuery.refetch()}>{t('重试')}</button>
        </p>
      ) : activeQuery.isPending ? (
        <p role="status" className="py-5 text-sm text-muted-foreground">{t('正在加载…')}</p>
      ) : <>
      {tab === 'smtp' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Panel skipGlass className="p-6 lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">{t("SMTP 发信服务器配置")}</h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {t("未启用时默认进入 dev_preview，验证码回显至前端与控制台，方便本地联调注册")}
                </p>
              </div>
              <Switch
                size="md"
                theme={theme}
                color="#3291FF"
                label={t("启用外部 SMTP")}
                checked={smtpForm.enabled}
                onChange={(enabled) => setSmtpForm((p) => ({ ...p, enabled }))}
              />
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--muted-foreground)]">{t("常用预设：")}</span>
              {smtpPresets().map((preset) => (
                <GlassButton
                  material="tinted"
                  size="sm"
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setSmtpForm((p) => ({
                      ...p,
                      host: preset.host,
                      port: preset.port,
                      secure: preset.secure,
                      ...(preset.user ? { user: preset.user } : {}),
                    }))
                  }
                  className="bg-stage text-foreground"
                >
                  {preset.label}
                </GlassButton>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">SMTP Host</div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  aria-label="SMTP Host"
                  placeholder={t("例如 smtp.resend.com / smtp.qq.com")}
                  value={smtpForm.host}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, host: e.target.value }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                  {t("端口 (465 SSL / 587 STARTTLS)")}
                </div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="number"
                  aria-label={t("SMTP 端口")}
                  value={smtpForm.port}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, port: e.target.value }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">{t("认证用户名")}</div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  aria-label={t("认证用户名")}
                  placeholder={t("resend 或发信账号")}
                  value={smtpForm.user}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, user: e.target.value }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                  {t("授权码 / 密码")} {smtpQuery.data?.data?.hasPassword ? t("（已配置，留空不变）") : ''}
                </div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="password"
                  aria-label={t("SMTP 授权码或密码")}
                  placeholder={t("输入 SMTP 密码或 API Secret")}
                  value={smtpForm.pass}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, pass: e.target.value }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">{t("发件人名称")}</div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  aria-label={t("发件人名称")}
                  value={smtpForm.fromName}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, fromName: e.target.value }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">{t("发件人邮箱")}</div>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  aria-label={t("发件人邮箱")}
                  value={smtpForm.fromEmail}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, fromEmail: e.target.value }))}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
              <Switch
                size="sm"
                theme={theme}
                color="#1765ce"
                label={t("强制 TLS/SSL 加密连接")}
                checked={smtpForm.secure}
                onChange={(secure) => setSmtpForm((p) => ({ ...p, secure }))}
              />
              <GlassActionButton
                size="lg"
                material="tinted"
                className="bg-primary text-white"
                aria-label={t("保存 SMTP 配置")}
                pendingLabel={t("保存中")}
                successLabel={t("已保存")}
                resetAfter={1800}
                onAction={handleSaveSmtp}
              >
                {t("保存 SMTP 配置")}
              </GlassActionButton>
            </div>
          </Panel>

          <Panel skipGlass className="p-6">
            <h2 className="text-sm font-semibold">{t("发送测试邮件")}</h2>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              {t("验证 TLS 握手与发信模版渲染是否正常。")}
            </p>
            <div className="mt-4 flex flex-col gap-3">
              <PlatformInput
                size="lg"
                className="w-full"
                type="email"
                aria-label={t("测试收件箱")}
                placeholder={t("测试收件箱")}
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />
              <div className="flex justify-end">
                <GlassButton
                  size="lg"
                  material="tinted"
                  className="bg-stage text-foreground"
                  aria-label={t("发送测试邮件")}
                  disabled={testing || !testEmail.trim()}
                  onClick={async () => {
                    setTesting(true);
                    try {
                      await handleTestSmtp();
                    } catch {
                      toast.error({ title: t("测试失败，请检查发信设置和收件地址。") });
                    } finally {
                      setTesting(false);
                    }
                  }}
                >
                  {testing ? t("正在发送…") : t("发送测试邮件")}
                </GlassButton>
              </div>
            </div>
          </Panel>
        </div>
      ) : null}

      {tab === 'templates' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Panel skipGlass className="p-4">
            <h2 className="mb-3 px-2 text-sm font-semibold">{t("邮件模板")}</h2>
            <div className="flex flex-col gap-2">
              {templates.map((tpl) => (
                <GlassButton
                  material="tinted"
                  size="md"
                  key={tpl.key}
                  type="button"
                  onClick={() => setActiveTemplate(tpl.key)}
                  aria-pressed={activeTemplate === tpl.key}
                >
                  <div className="text-[13px]">{tpl.title}</div>
                </GlassButton>
              ))}
            </div>
          </Panel>

          <Panel skipGlass className="overflow-hidden lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{currentTemplate?.subject}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {previewMode === 'html' ? (
                  <PlatformTabs
                    aria-label={t("预览视口")}
                    size="md"
                    value={previewDevice}
                    onValueChange={setPreviewDevice}
                    options={[
                      { value: 'desktop', label: t("桌面") },
                      { value: 'mobile', label: t("手机") },
                    ]}
                  />
                ) : null}
                <PlatformTabs
                  aria-label={t("预览格式")}
                  size="md"
                  value={previewMode}
                  onValueChange={setPreviewMode}
                  options={[
                    { value: 'html', label: 'HTML' },
                    { value: 'text', label: t("纯文本") },
                  ]}
                />
                {currentTemplate ? (
                  <GlassButton
                    size="md"
                    material="tinted"
                    className="bg-stage text-foreground"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        previewMode === 'html' ? currentTemplate.html : currentTemplate.text,
                      );
                      toast({ title: t("已复制模板源码") });
                    }}
                  >
                    <HugeiconsIcon icon={CopyIcon} size={13} />
                    {t("复制")}
                  </GlassButton>
                ) : null}
              </div>
            </div>

            {previewMode === 'html' && currentTemplate ? (
              <div className="flex justify-center">
                <iframe
                  title={currentTemplate.title}
                  sandbox=""
                  srcDoc={currentTemplate.html}
                  className={`h-[680px] max-w-full border-0 bg-white transition-[width] duration-200 ${
                    previewDevice === 'mobile' ? 'w-[375px]' : 'w-full'
                  }`}
                />
              </div>
            ) : (
              <pre className="whitespace-pre-wrap wrap-anywhere p-5 font-mono text-xs leading-relaxed">
                {currentTemplate?.text}
              </pre>
            )}
          </Panel>
        </div>
      ) : null}

      {tab === 'mail_logs' ? (
        <Panel skipGlass className="overflow-hidden">
          <div className="table-region">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("收件人")}</th>
                  <th className="px-4 py-3 font-medium">{t("模板")}</th>
                  <th className="px-4 py-3 font-medium">{t("主题")}</th>
                  <th className="px-4 py-3 font-medium">{t("投递状态")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("时间")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(mailLogsQuery.data?.data ?? []).map((log) => (
                  <tr key={log.id}>
                    <td data-label={t("收件人")} className="px-5 py-3 font-mono text-xs">
                      {log.toEmail}
                    </td>
                    <td data-label={t("模板")} className="px-4 py-3 font-mono text-xs">
                      {log.templateKey}
                    </td>
                    <td data-label={t("主题")} className="px-4 py-3 text-xs">
                      {log.subject}
                    </td>
                    <td data-label={t("投递状态")} className="px-4 py-3">
                      <StatusPill
                        label={log.status}
                        tone={log.status === 'sent' ? 'ok' : log.status === 'dev_preview' ? 'info' : 'err'}
                      />
                    </td>
                    <td
                      data-label={t("时间")}
                      className="px-5 py-3 text-right text-xs text-[var(--muted-foreground)]"
                    >
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {tab === 'general' ? (
        <section className="border-t border-border pt-6">
          <h2 className="mb-5 text-base font-semibold">{t("平台注册与安全策略")}</h2>
          <div className="grid max-w-3xl gap-5 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">{t("平台名称")}</div>
              <PlatformInput
                size="lg"
                className="w-full"
                aria-label={t('平台名称')}
                value={generalForm.platformName}
                onChange={(e) => setGeneralForm((p) => ({ ...p, platformName: e.target.value }))}
              />
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                {t("新用户默认赠送额度 (USD)")}
              </div>
              <PlatformInput
                size="lg"
                className="w-full"
                type="number"
                aria-label={t('新用户默认赠送额度 (USD)')}
                value={String(generalForm.defaultUserCredit)}
                onChange={(e) =>
                  setGeneralForm((p) => ({ ...p, defaultUserCredit: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="col-span-full flex flex-col gap-5 border-y border-border py-6">
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("开放用户自助注册")}
                checked={generalForm.allowRegistration}
                onChange={(allowRegistration) => setGeneralForm((p) => ({ ...p, allowRegistration }))}
              />
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("注册时校验 6 位邮箱验证码")}
                checked={generalForm.requireEmailVerification}
                onChange={(requireEmailVerification) =>
                  setGeneralForm((p) => ({ ...p, requireEmailVerification }))
                }
              />
              <Switch
                size="sm"
                theme={theme}
                color="#3291FF"
                label={t("保存提问与回复摘要")}
                checked={generalForm.storePromptContent}
                onChange={(storePromptContent) => setGeneralForm((p) => ({ ...p, storePromptContent }))}
              />
            </div>
            <div className="col-span-full flex justify-start">
              <GlassActionButton
                size="lg"
                material="tinted"
                className="bg-primary text-white"
                aria-label={t("保存全局设置")}
                pendingLabel={t("保存中")}
                successLabel={t("已保存")}
                resetAfter={1800}
                onAction={handleSaveGeneral}
              >
                {t("保存全局设置")}
              </GlassActionButton>
            </div>
          </div>
        </section>
      ) : null}

      {tab === 'audit' ? (
        <Panel skipGlass className="overflow-hidden">
          <div className="table-region">
            <table className="data-table w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--muted)] text-xs text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("操作人")}</th>
                  <th className="px-4 py-3 font-medium">{t("动作")}</th>
                  <th className="px-4 py-3 font-medium">{t("对象")}</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                  <th className="px-5 py-3 text-right font-medium">{t("时间")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(auditQuery.data?.data ?? []).map((item) => (
                  <tr key={item.id}>
                    <td data-label={t("操作人")} className="px-5 py-3 text-xs">
                      {item.actorEmail}
                    </td>
                    <td data-label={t("动作")} className="px-4 py-3 font-mono text-xs text-[var(--brand)]">
                      {item.action}
                    </td>
                    <td
                      data-label={t("对象")}
                      className="px-4 py-3 font-mono text-xs text-[var(--muted-foreground)]"
                    >
                      {[item.targetType, item.targetId?.slice(0, 14)].filter(Boolean).join(' · ') || t("未记录")}
                    </td>
                    <td data-label="IP" className="px-4 py-3 font-mono text-xs">
                      {item.ipAddress}
                    </td>
                    <td
                      data-label={t("时间")}
                      className="px-5 py-3 text-right text-xs text-[var(--muted-foreground)]"
                    >
                      {formatDateTime(item.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
      </>}
    </div>
  );
}
