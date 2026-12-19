import english from './en.json';
import { useSyncExternalStore } from 'react';

const key = 'hfi-language';
const listeners = new Set<() => void>();
function initialLanguage() {
  try {
    return localStorage.getItem(key) === 'en' ? 'en' : 'zh-CN';
  } catch {
    return 'zh-CN';
  }
}
export let language = initialLanguage();
document.documentElement.lang = language;

export function toggleLanguage() {
  language = language === 'en' ? 'zh-CN' : 'en';
  document.documentElement.lang = language;
  try { localStorage.setItem(key, language); } catch { /* Private browsing */ }
  listeners.forEach(listener => listener());
}

export function useLanguage() {
  return useSyncExternalStore(listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => language);
}

export function t(key: keyof typeof english, ...values: unknown[]) {
  return (language === 'en' ? english[key] : key).replace(/\{(\d+)\}/g, (_, i) => String(values[i]));
}
