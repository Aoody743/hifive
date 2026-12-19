import { useMemo, useSyncExternalStore } from 'react';
import { useAuthStore } from './auth';
import { normalizePlan, type CoursePlan } from './coursePlan';

export const CUSTOM_PROMPT_LIMIT = 2000;
export const DEFAULT_CHAT_PREFERENCES = {
  hintsFirst: true,
  liquidGlass: false,
  bubbles: false,
  advanced: false,
  modelControl: 'slider' as 'slider' | 'model',
  customPrompt: '',
};
export type Preferences = typeof DEFAULT_CHAT_PREFERENCES & CoursePlan;

const changed = 'hfi:chat-preferences';
const keyFor = (userId: string) => 'hfi-chat-preferences:v1:' + userId;
const sessionPreferences = new Map<string, string>();

function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener('storage', notify);
  };
}

function read(key?: string) {
  if (!key) return null;
  try {
    return sessionPreferences.get(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

function normalize(value: Partial<Preferences> | null): Preferences {
  return {
    ...normalizePlan(value),
    hintsFirst: value?.hintsFirst !== false,
    liquidGlass: value?.liquidGlass === true,
    bubbles: value?.bubbles === true,
    advanced: value?.advanced === true,
    modelControl: value?.modelControl === 'model' ? 'model' : 'slider',
    customPrompt: typeof value?.customPrompt === 'string' ? value.customPrompt.slice(0, CUSTOM_PROMPT_LIMIT) : '',
  };
}

export function usePreferences(): Preferences {
  const userId = useAuthStore(s => s.user?.id);
  const raw = useSyncExternalStore(subscribe, () => read(userId && keyFor(userId)), () => null);
  return useMemo(() => {
    // Only migrate the old shared filter if a personal grade has never been saved.
    let value: Partial<Preferences> | null = null;
    try {
      if (raw) value = JSON.parse(raw);
    } catch { /* Ignore invalid browser data. */ }
    if (value?.grade === undefined) {
      const grade = read(userId && `hfi-grade:${userId}`);
      if (grade) return normalize({ ...value, grade: grade as CoursePlan['grade'] });
    }
    return normalize(value);
  }, [raw, userId]);
}

export function savePreferences(userId: string, value: Preferences) {
  if (!userId || userId !== useAuthStore.getState().user?.id) return false;
  const key = keyFor(userId);
  const raw = JSON.stringify(normalize(value));
  try {
    localStorage.setItem(key, raw);
    sessionPreferences.delete(key);
  } catch {
    // Course selection must still work if storage is blocked or full.
    sessionPreferences.set(key, raw);
  }
  window.dispatchEvent(new Event(changed));
  return sessionPreferences.has(key) ? 'temporary' : true;
}
