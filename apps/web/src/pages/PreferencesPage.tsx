import { useId, useLayoutEffect, useRef, useState } from 'react';
import { courseSubjects, grades, matchesCourse, type Course } from '@hfi/shared';
import { ArrowLeft02Icon, ArrowRight02Icon, Tick02Icon, TranslateIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { toast } from '@/components/liquid-glass/glass-toast';
import { SearchField } from '@/components/ui/CourseBrowser';
import { CourseMark } from '@/components/ui/CourseMark';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { catalog, courseName } from '@/components/ui/CourseSelect';
import { StudyDialog } from '@/components/ui/StudyDialog';
import { useAuthStore } from '@/lib/auth';
import { apiRequest } from '@/lib/api';
import type { PublicUser } from '@hfi/shared';
import { Camera01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { needsOnboarding, normalizePlan, offered } from '@/lib/coursePlan';
import { CUSTOM_PROMPT_LIMIT, DEFAULT_CHAT_PREFERENCES, savePreferences, usePreferences, type Preferences } from '@/lib/preferences';
import { t, toggleLanguage, useLanguage } from '@/lib/locale';
import { replaceRoute } from '@/lib/router';
import { useTheme } from '@/lib/theme';
import './preferences.css';

type Editor = { draft: Preferences; update: (patch: Partial<Preferences>) => void };

function useEditor(userId: string) {
  const en = useLanguage() === 'en';
  const user = useAuthStore(s => s.user!);
  const [nickname, setNickname] = useState(user.nickname ?? '');
  const [avatar, setAvatar] = useState(user.avatar ?? '');
  const [busy, setBusy] = useState(false);
  const saved = usePreferences();
  const [draft, setDraft] = useState(saved);
  const update = (patch: Partial<Preferences>) => setDraft(prev => ({ ...prev, ...patch }));
  // Keep out-of-scope picks while switching grades, but only commit visible choices.
  const plan = normalizePlan(draft);
  const save = async () => {
    if (busy || needsOnboarding(plan) || useAuthStore.getState().user?.id !== userId) return false;
    if (nickname.trim() !== (user.nickname ?? '') || avatar !== (user.avatar ?? '')) {
      setBusy(true);
      try {
        const { data } = await apiRequest<PublicUser>('/api/v1/me/profile', {
          method: 'PATCH', body: JSON.stringify({ nickname: nickname.trim(), avatar }),
        });
        if (data.id !== userId || useAuthStore.getState().user?.id !== userId) return false;
        useAuthStore.setState({ user: data });
      } catch {
        toast({ title: en ? 'Could not save your profile.' : '个人资料保存失败，请重试。' });
        return false;
      } finally { setBusy(false); }
    }
    const result = savePreferences(userId, draft);
    if (result === 'temporary') toast({ title: en
      ? 'Settings saved for this session only.'
      : '设置仅在本次会话生效。' });
    else if (!result) toast({ title: t('登录已过期，请重新登录。') });
    return !!result;
  };
  const chooseAvatar = async (file: File) => {
    setBusy(true);
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 192;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 192, 192);
      const side = Math.min(image.width, image.height);
      ctx.drawImage(image, (image.width-side)/2, (image.height-side)/2, side, side, 0, 0, 192, 192);
      image.close();
      setAvatar(canvas.toDataURL('image/jpeg', .88));
    } catch {
      toast({ title: en ? 'Choose a valid image.' : '无法读取头像，请重新选择图片。' });
    } finally { setBusy(false); }
  };
  const profile = <div className="flex items-center gap-4 py-4">
    <label className="relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-blue-100 text-xl font-semibold text-blue-800 focus-within:ring-2"
      title={en ? 'Change avatar' : '更换头像'}>
      {avatar ? <img className="size-full rounded-full" src={avatar} alt="" /> : Array.from(nickname.trim() || user.username)[0]?.toUpperCase()}
      <span className="absolute -right-1 bottom-0 rounded-full border border-border bg-surface p-1 text-foreground"><HugeiconsIcon icon={Camera01Icon} size={14} /></span>
      <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} aria-label={en ? 'Change avatar' : '更换头像'}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void chooseAvatar(file); }} />
    </label>
    <label className="min-w-0 flex-1 text-sm font-medium">{en ? 'Nickname' : '昵称'}
      <input className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-base" autoComplete="nickname"
        placeholder={user.username} value={nickname} maxLength={32} disabled={busy} onChange={event => setNickname(event.target.value)} />
    </label>
    {avatar && <button className="shell-icon" type="button" title={en ? 'Remove avatar' : '移除头像'} aria-label={en ? 'Remove avatar' : '移除头像'}
      disabled={busy} onClick={() => setAvatar('')}><HugeiconsIcon icon={Cancel01Icon} size={18} /></button>}
  </div>;
  return { draft, update, plan, save, profile, busy };
}

function PlanLevels({ plan: { grade, program }, update }: Pick<ReturnType<typeof useEditor>, 'plan' | 'update'>) {
  const en = useLanguage() === 'en';
  return <div className="plan-levels">
    <fieldset className="plan-grade">
      <legend>{en ? 'Grade' : '年级'}</legend>
      <div>
        {grades.map(year => <label key={year} data-selected={grade === year}>
          <input type="radio" name="grade" value={year} checked={grade === year} onChange={() => update({ grade: year })} />
          <span>{year}</span>
        </label>)}
      </div>
    </fieldset>
    {grade === 'Y10' && <fieldset className="plan-program">
      <legend>{en ? 'Program' : '学制'}</legend>
      <div>
        {([3, 4] as const).map(length => <label key={length} data-selected={program === length}>
          <input type="radio" name="program" value={length} checked={program === length}
            onChange={() => update({ program: length })} />
          <span>{en ? `${length}-year` : length === 3 ? '三年制' : '四年制'}</span>
        </label>)}
      </div>
    </fieldset>}
  </div>;
}

function CourseChoices({ draft, update }: Editor) {
  const en = useLanguage() === 'en';
  const [query, setQuery] = useState('');
  const available = catalog.filter(c => offered(c, draft));
  const matches = available.filter(c => matchesCourse(c, query));
  const option = (course: Course) => {
    const checked = draft.courseIds.includes(course.id);
    return <label key={course.id} data-selected={checked}>
      <CourseMark course={course} size={18} />
      <span>{courseName(course.id).replace(/^Y\d+ /, '')}</span>
      <input type="checkbox" checked={checked} value={course.id} onChange={() => update({
        courseIds: checked ? draft.courseIds.filter(id => id !== course.id) : [...draft.courseIds, course.id],
      })} />
      <span className="plan-check" aria-hidden>{checked && <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={3} />}</span>
    </label>;
  };
  return <>
    {available.length > 12 && <SearchField label={t('搜索课程')} value={query} change={setQuery} />}
    <div className="plan-list" key={query}>
      {!matches.length && <p role="status">{en ? 'No matching courses' : '没有符合条件的课程'}</p>}
      {courseSubjects.map(subject => {
        const items = matches.filter(c => c.subject === subject.id);
        if (!items.length) return null;
        return <fieldset key={subject.id}>
          <legend>{en ? subject.en : subject.zh}</legend>
          <div className="plan-options">{items.map(option)}</div>
        </fieldset>;
      })}
    </div>
  </>;
}

function CourseCount({ count }: { count: number }) {
  const en = useLanguage() === 'en';
  return <span className="plan-count" aria-live="polite">{count
    ? en ? `${count} selected` : `已选 ${count} 门`
    : en ? 'Choose at least one course' : '至少选择一门课'}</span>;
}

function ChatSwitches({ draft, update, settings }: Editor & { settings?: boolean }) {
  const [theme] = useTheme();
  const en = useLanguage() === 'en';
  return <div className="chat-switches flex flex-col divide-y divide-border [&>div]:min-h-14 [&>div]:justify-between [&_label]:flex-1 [&_label]:py-3 [&_label>span]:text-body-sm!">
    <Switch theme={theme} labelSide="left" label={t('液态玻璃')} color="#2464ef"
      checked={draft.liquidGlass} onChange={liquidGlass => update({ liquidGlass })} />
    <Switch theme={theme} labelSide="left" label={t('聊天气泡')} color="#2464ef"
      checked={draft.bubbles} onChange={bubbles => update({ bubbles })} />
    {settings && <Switch theme={theme} labelSide="left" label={en ? 'Give hints first in course chats' : '学科对话先给提示'} color="#2464ef"
      checked={draft.hintsFirst} onChange={hintsFirst => update({ hintsFirst })} />}
    {settings && <Switch theme={theme} labelSide="left" label={en ? 'Advanced mode' : '高级模式'} color="#2464ef"
      checked={draft.advanced} onChange={advanced => update({ advanced })} />}
    {settings && draft.advanced && <div className="flex items-center">
      <PlatformTabs<'slider' | 'model'> size="md" value={draft.modelControl} onValueChange={modelControl => update({ modelControl })}
        aria-label={en ? 'Model control' : '模型控制方式'} options={[
          { value: 'slider', label: en ? 'Response slider' : '档位滑动条' },
          { value: 'model', label: en ? 'Model picker' : '模型选择器' },
        ]} />
    </div>}
  </div>;
}

export function CourseOnboarding() {
  const en = useLanguage() === 'en';
  const userId = useAuthStore(s => s.user!.id);
  const editor = useEditor(userId);
  const { grade, program, courseIds } = editor.plan;
  const [choosing, setChoosing] = useState(false);
  if (choosing) return <StudyDialog key="courses" className="course-onboarding choose-courses"
    title={en ? 'Pick courses' : '选择你的课程'}
    actions={<button type="button" className="onboarding-back" onClick={() => setChoosing(false)}
      aria-label={en ? 'Change grade or program' : '修改年级或学制'}>
      <HugeiconsIcon icon={ArrowLeft02Icon} size={15} aria-hidden />
      {grade}{grade === 'Y10' && program && ` · ${en ? `${program}-year` : program === 3 ? '三年制' : '四年制'}`}
    </button>}>
    <CourseChoices {...editor} />
    <footer>
      <CourseCount count={courseIds.length} />
      <button type="button" className="campus-primary" disabled={editor.busy || !courseIds.length} onClick={editor.save}>
        {en ? 'Start learning' : '开始学习'}
      </button>
    </footer>
  </StudyDialog>;
  return <StudyDialog key="profile" className="course-onboarding welcome-plan"
    title={<><img src="/hifive.svg" alt="" width={32} height={32} />{en ? 'Welcome to HiFive' : '欢迎使用 HiFive'}</>}
    actions={<button type="button" className="onboarding-language" onClick={toggleLanguage}>
      <HugeiconsIcon icon={TranslateIcon} size={16} aria-hidden />{en ? '中文' : 'English'}
    </button>}>
    <div className="welcome-body">
      {editor.profile}
      <PlanLevels {...editor} />
      <ChatSwitches {...editor} />
    </div>
    <footer>
      <button type="button" className="campus-primary" disabled={!grade || (grade === 'Y10' && !program)} onClick={() => setChoosing(true)}>
        {en ? 'Next' : '下一步'}<HugeiconsIcon icon={ArrowRight02Icon} size={16} aria-hidden />
      </button>
    </footer>
  </StudyDialog>;
}

function ChatSettings({ draft, update }: Editor) {
  const id = useId();
  const prompt = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = prompt.current!;
    const main = field.closest('main')!;
    const header = main.querySelector<HTMLElement>('.preferences-heading')!;
    const viewport = window.visualViewport;
    const reveal = () => {
      // A keyboard may cover the scroll container without resizing it.
      const bounds = main.getBoundingClientRect();
      const visible = viewport?.scale === 1 ? viewport : null;
      const top = Math.max(header.getBoundingClientRect().bottom, visible?.offsetTop ?? 0) + 8;
      const bottom = Math.min(bounds.bottom, visible ? visible.offsetTop + visible.height : window.innerHeight);
      field.parentElement!.style.paddingBottom = `${Math.max(0, bounds.bottom - bottom)}px`;
      field.style.maxHeight = `${Math.max(48, bottom - top - 8)}px`;
      if (document.activeElement !== field) return;
      const box = field.getBoundingClientRect();
      if (box.bottom > bottom - 8) main.scrollTop += box.bottom - bottom + 8;
      else if (box.top < top) main.scrollTop += box.top - top;
    };
    field.addEventListener('focus', reveal);
    (viewport ?? window).addEventListener('resize', reveal);
    viewport?.addEventListener('scroll', reveal);
    return () => {
      field.removeEventListener('focus', reveal);
      (viewport ?? window).removeEventListener('resize', reveal);
      viewport?.removeEventListener('scroll', reveal);
    };
  }, []);
  return <div className="chat-settings">
      <ChatSwitches draft={draft} update={update} settings />
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-body-sm font-medium">{t('自定义提示词')}</label>
        <span className="text-caption text-muted-foreground tabular-nums">{draft.customPrompt.length} / {CUSTOM_PROMPT_LIMIT}</span>
      </div>
      <textarea id={id} ref={prompt} rows={5} value={draft.customPrompt} maxLength={CUSTOM_PROMPT_LIMIT}
        className="mt-3 block w-full resize-y rounded-lg border border-border px-3 py-2.5 text-base leading-6 text-foreground placeholder:text-muted-foreground focus:border-[var(--ring)] sm:text-body-sm"
        placeholder={t('例如：用生活中的例子解释抽象概念。')} aria-describedby={id + '-note'}
        onChange={e => update({ customPrompt: e.currentTarget.value })} />
      <p id={id + '-note'} className="mt-2 text-caption text-muted-foreground">
        {t('设置保存在此浏览器。提示词会随消息发送给模型。')}
      </p>
      <button className="reset-chat" disabled={draft.hintsFirst && !draft.advanced && draft.modelControl === 'slider' && !draft.liquidGlass && !draft.bubbles && !draft.customPrompt}
        onClick={() => update(DEFAULT_CHAT_PREFERENCES)}>{t('恢复默认')}</button>
  </div>;
}

function leaveSettings() {
  if (window.history.state?.fromWorkspace) window.history.back();
  else replaceRoute('/');
}

export function PreferencesPage({ userId }: { userId: string }) {
  const en = useLanguage() === 'en';
  const editor = useEditor(userId);
  const { plan } = editor;
  const [chat, setChat] = useState(() => new URLSearchParams(location.search).get('tab') === 'chat');
  const back = useRef<HTMLButtonElement>(null);
  const cancel = en ? 'Back without saving' : '返回并放弃更改';
  useLayoutEffect(() => {
    const fromCourses = window.history.state?.fromCourseSettings;
    back.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const trigger = fromCourses ? document.querySelector<HTMLElement>('.course-settings') : null;
        (trigger ?? document.getElementById('account-menu'))?.focus({ preventScroll: true });
      });
    };
  }, []);
  return <div className="campus-page preferences-page" onKeyDown={event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.target instanceof HTMLInputElement && event.target.type === 'search' && event.target.value) return;
    leaveSettings();
  }}>
    <header className="preferences-heading">
      <button ref={back} className="shell-icon" aria-label={cancel} title={cancel} onClick={leaveSettings}>
        <HugeiconsIcon icon={ArrowLeft02Icon} size={21} aria-hidden />
      </button>
      <h1>{t('设置')}</h1>
      <button className="campus-primary save-preferences" disabled={editor.busy || needsOnboarding(plan)}
        onClick={async () => { if (await editor.save()) leaveSettings(); }}>{t('保存')}</button>
    </header>
    {editor.profile}
    <div className="campus-sections">
      <div className="campus-views" role="group" aria-label={t('设置')}>
        <button aria-pressed={!chat} onClick={() => setChat(false)}>{en ? 'My courses' : '我的课程'}</button>
        <button aria-pressed={chat} onClick={() => setChat(true)}>{t('对话设置')}</button>
      </div>
      {(!chat || !plan.courseIds.length) && <CourseCount count={plan.courseIds.length} />}
    </div>
    {chat ? <ChatSettings {...editor} /> : <div className="plan-editor">
      <PlanLevels {...editor} />
      {(plan.grade !== 'Y10' || plan.program) && <CourseChoices key={`${plan.grade}:${plan.program}`} {...editor} />}
    </div>}
  </div>;
}
