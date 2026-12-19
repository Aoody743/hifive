import { HugeiconsIcon } from '@hugeicons/react';
import { Moon02Icon, Sun03Icon, TranslateIcon } from '@hugeicons/core-free-icons';
import { t, toggleLanguage, useLanguage } from '@/lib/locale';
import { turnTheme, useTheme } from '@/lib/theme';
import './guest.css';

export function GuestTools() {
  const [theme] = useTheme();
  const dark = theme === 'dark';
  const themeLabel = dark ? t('切换至浅色模式') : t('切换至深色模式');
  const languageLabel = useLanguage() === 'en' ? '简体中文' : 'English';
  return <div className="guest-tools">
    <button title={languageLabel} aria-label={languageLabel} onClick={toggleLanguage}>
      <HugeiconsIcon icon={TranslateIcon} size={20} />
    </button>
    <button title={themeLabel} aria-label={themeLabel} onClick={() => turnTheme(dark ? 'light' : 'dark')}>
      <HugeiconsIcon icon={dark ? Sun03Icon : Moon02Icon} size={20} />
    </button>
  </div>;
}
