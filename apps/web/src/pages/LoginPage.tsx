import { t, language } from '@/lib/locale';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Field } from '@ui-sdk/react/field';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft02Icon, LockPasswordIcon, Mail01Icon } from '@hugeicons/core-free-icons';
import { isSchoolEmail, type PublicUser } from '@hfi/shared';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { GlassButton } from '@/components/liquid-glass';
import { PlatformInput, GlassInputError } from '@/components/ui/PlatformInput';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { navigate, parseActivityRoute } from '@/lib/router';
import { GuestTools } from './GuestTools';

type AuthMode = 'login' | 'register' | 'reset';

function authError(err: unknown) {
  if (language === 'en' && err instanceof Error && !/\p{Script=Han}|HTTP|fetch/u.test(err.message)) return err.message;
  return err instanceof Error && /^[\p{Script=Han}][^:]*$/u.test(err.message) && !err.message.includes('HTTP')
    ? err.message : t("请检查填写的信息和网络连接后重试。");
}

export function LoginPage() {
  const { setSession } = useAuthStore();
  const [mode, setMode] = useState<AuthMode>('login');
  const [pending, setPending] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const publicCfg = useQuery({
    queryKey: ['auth-public-config'],
    queryFn: () =>
      apiRequest<{
        platformName: string;
        allowRegistration: boolean;
        requireEmailVerification: boolean;
        smtpEnabled: boolean;
      }>('/api/v1/auth/public-config'),
  });

  useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setPassword('');
    setCode('');
    setDevOtpHint(null);
  };

  const handleSendCode = async () => {
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg(t("请输入邮箱地址"));
      return;
    }
    if (mode === 'register' && !isSchoolEmail(email)) {
      setErrorMsg(t('仅支持 @gdhfi.com 邮箱注册'));
      return;
    }
    const purpose = mode === 'reset' ? 'reset_password' : 'register';
    try {
      const res = await apiRequest<{
        sent: boolean;
        deliveryMode: 'sent' | 'dev_preview';
        devPreviewCode?: string;
      }>('/api/v1/auth/send-code', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), purpose }),
      });
      setCountdown(60);
      if (res.data.devPreviewCode) {
        setDevOtpHint(res.data.devPreviewCode);
        setCode(res.data.devPreviewCode);
        toast({
          title: t("本地预览验证码已填入"),
          description: t("验证码：{0}", res.data.devPreviewCode),
        });
      } else {
        setDevOtpHint(null);
        toast({ title: t("验证码已发送至邮箱") });
      }
    } catch (err) {
      setErrorMsg(authError(err));
    }
  };

  const handleAuthAction = async () => {
    setErrorMsg(null);

    if (mode === 'login') {
      if (!identifier.trim() || !password) {
        throw new Error(t("请输入账号与密码"));
      }
      const res = await apiRequest<{ accessToken: string; user: PublicUser }>('/api/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim(), password }),
        });
      return res.data;
    }

    if (mode === 'register') {
      if (!isSchoolEmail(email)) throw new Error(t('仅支持 @gdhfi.com 邮箱注册'));
      if (!email.trim() || !username.trim() || password.length < 8) {
        throw new Error(t("请填写邮箱、用户名及至少 8 位密码"));
      }
      const res = await apiRequest<{ accessToken: string; user: PublicUser }>('/api/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            username: username.trim(),
            password,
            ...(code.trim() ? { code: code.trim() } : {}),
          }),
        });
      return res.data;
    }

    if (!email.trim() || !code.trim() || password.length < 8) {
      throw new Error(t("请填写邮箱、6 位验证码及至少 8 位新密码"));
    }
    await apiRequest('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          newPassword: password,
        }),
      });
    toast({ title: t("密码已重置，请使用新密码登录") });
    setIdentifier(email.trim());
    switchMode('login');
  };

  const submit = async () => {
    if (pending) return;
    setPending(true);
    try {
      const session = await handleAuthAction();
      if (!session) return;
      setSession(session.accessToken, session.user);
      if (location.pathname !== '/notes' && !parseActivityRoute(location.pathname)) navigate('/');
    } catch (err) {
      setErrorMsg(authError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="guest auth-page">
      <GuestTools />
      <main>
        <h1><a className="auth-brand" href="/" aria-label={t('返回首页')}><HfiLogo /></a></h1>
        <form onSubmit={event => { event.preventDefault(); void submit(); }}>
          {mode === 'reset' ? (
            <div className="mb-5 flex items-center justify-between">
              <GlassButton material="tinted" size="sm"
                type="button"
                disabled={pending}
                onClick={() => switchMode('login')}
                className="bg-stage text-foreground"
              >
                <HugeiconsIcon icon={ArrowLeft02Icon} size={15} />
                {t("返回登录")}
              </GlassButton>
              <span className="text-sm font-semibold">{t("找回密码")}</span>
            </div>
          ) : (
            <div className="mb-6 flex justify-center">
              {publicCfg.data?.data.allowRegistration !== false && <PlatformTabs
                aria-label={t("登录或注册")}
                size="sm"
                value={mode}
                onValueChange={(next) => { if (!pending) switchMode(next); }}
                options={[
                  { value: 'login', label: t("登录") },
                  { value: 'register', label: t("注册") },
                ]}
              />}
            </div>
          )}

          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3.5">
            {mode === 'login' ? (
              <PlatformInput
                size="lg"
                className="w-full"
                aria-label={t("邮箱或用户名")}
                placeholder={t("邮箱或用户名")}
                autoComplete="username"
                start={<HugeiconsIcon icon={Mail01Icon} size={18} />}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            ) : (
              <>
                <PlatformInput
                  size="lg"
                  className="w-full"
                  type="email"
                  autoComplete="email"
                  aria-label={t("邮箱地址")}
                  placeholder={mode === 'register' ? 'name@gdhfi.com' : t("邮箱地址")}
                  start={<HugeiconsIcon icon={Mail01Icon} size={18} />}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                {mode === 'register' ? (
                  <PlatformInput
                    size="lg"
                    className="w-full"
                    aria-label={t("用户名")}
                    autoComplete="username"
                    placeholder={t("用户名")}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                ) : null}

                {mode === 'reset' || publicCfg.data?.data.requireEmailVerification !== false ? (
                  <div className="flex items-center gap-2">
                    <PlatformInput
                      size="lg"
                      className="min-w-0 flex-1"
                      aria-label={t("6 位邮箱验证码")}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      placeholder={t("6 位验证码")}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                    <GlassButton
                      type="button"
                      size="lg"
                      disabled={countdown > 0}
                      onClick={() => void handleSendCode()}
                    >
                      {countdown > 0 ? `${countdown}s` : t("获取验证码")}
                    </GlassButton>
                  </div>
                ) : null}
              </>
            )}

            <Field invalid={!!errorMsg}>
            <PlatformInput
              size="lg"
              className="w-full"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              start={<HugeiconsIcon icon={LockPasswordIcon} size={18} />}
              aria-label={mode === 'reset' ? t("新密码") : t("密码")}
              placeholder={mode === 'login' ? t("密码") : t("设置密码（至少 8 位）")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {errorMsg && <GlassInputError match={true}>{errorMsg}</GlassInputError>}
            </Field>

            {devOtpHint && mode !== 'login' ? (
              <div className="rounded-xl border border-current/10 bg-black/5 px-3 py-1.5 font-mono text-xs dark:bg-white/8">
                {t("预览验证码：")}{devOtpHint}
              </div>
            ) : null}

            <button className="guest-primary mt-2" type="submit" aria-busy={pending}>
              {pending ? (mode === 'reset' ? t('重置中') : t('验证中'))
                : mode === 'login' ? t('登录') : mode === 'register' ? t('创建账号') : t('确认重置')}
            </button>
            {mode === 'login' && <button type="button" className="auth-link self-center" onClick={() => switchMode('reset')}>{t('忘记密码')}</button>}
          </fieldset>
        </form>
        {mode !== 'reset' && <div className="auth-notes">
          <p>{t("登录后，笔记会自动保存，对话与所选课程关联，下次进入可以继续。")}</p>
          <p>{t("个人选课、对话和笔记不会同步到 GitHub，课程文件与同学发布的笔记分开保存。")}</p>
        </div>}
      </main>

      <GlassToaster />
    </div>
  );
}
