import { language, t, toggleLanguage } from '@/lib/locale';
import { TranslateIcon, Chat01Icon, Key01Icon, DashboardSquare01Icon, ServerStack01Icon, CpuIcon, UserGroupIcon, FileSearchIcon, Settings01Icon, Logout01Icon, ShieldUserIcon, ArrowLeft02Icon } from '@hugeicons/core-free-icons';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { BookOpen01Icon, ChartColumnIcon, CompassIcon, Moon02Icon, Sun03Icon, UserIcon, NoteEditIcon, ArrowUp01Icon, Search01Icon, PanelLeftCloseIcon, PanelLeftOpenIcon } from '@hugeicons/core-free-icons';
import { Menu01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import './shell.css';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu';
import { GlassToaster } from '@/components/liquid-glass/glass-toast';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { useAuthStore } from '@/lib/auth';
import { navigate, type RoutePath } from '@/lib/router';
import { turnTheme, useTheme } from '@/lib/theme';
import { usePreferences } from '@/lib/preferences';
import { EditChatDialog, RecentChat, type EditTarget } from './RecentChat';
import type { Chat, ChatEdit } from '@/lib/chatHistory';
import { courseName } from '@/components/ui/CourseSelect';

// Hugeicons names these after the panel state. The chevron indicates the next action.
const collapseLeft = PanelLeftOpenIcon;
const expandRight = PanelLeftCloseIcon;

export function AppShell({ route, mobile, children, chats, session, open, showHistory, updateChat }: {
  updateChat: (change: ChatEdit) => Promise<boolean>;
  route: RoutePath; mobile: boolean; children: ReactNode; chats: Chat[];
  session: { id: string; busy: boolean; resumable: boolean; courseId: string };
  open: (course: string, chat?: Chat) => void; showHistory: () => void;
}) {
  const en = language === 'en';
  const { liquidGlass } = usePreferences();
  const mainPages = [
    {value:'/',label:t('学习'),glyph:BookOpen01Icon},
    {value:'/notes',label:t('广场'),glyph:CompassIcon},
  ] as const;
  const adminPages = [
    {value:'/admin',label:t('概览'),glyph:DashboardSquare01Icon},
    {value:'/providers',label:t('服务商'),glyph:ServerStack01Icon},
    {value:'/routing',label:t('模型'),glyph:CpuIcon},
    {value:'/members',label:t('用户'),glyph:UserGroupIcon},
    {value:'/admin-logs',label:t('日志'),glyph:FileSearchIcon},
    {value:'/settings',label:t('设置'),glyph:Settings01Icon},
  ] as const;
  const { user, logout } = useAuthStore();
  const main = useRef<HTMLElement>(null);
  const scroll = useRef({ path: '', top: 0 });
  const path = route + location.search;
  const drawer = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem('hfi-compact-sidebar') === 'true'; }
    catch { return false; }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  useLayoutEffect(() => {
    drawer.current?.close();
    setMenuOpen(false);
    if (route !== '/chat' && path !== scroll.current.path) scroll.current = { path, top: 0 };
    main.current?.scrollTo(0, route === '/chat' ? 0 : scroll.current.top);
  }, [route, path]);
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [menuOpen]);
  const client = useQueryClient();
  const [theme] = useTheme();
  const admin = user?.role === 'super_admin' || user?.role === 'admin';
  const chatting = route === '/chat';
  const general = en ? 'Free chat' : '自由对话';
  const current = route.startsWith('/routing/') ? '/routing' : route;
  const ops = admin && (route === '/playground' || adminPages.some((item) => item.value === current));
  const library = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(0);
  useLayoutEffect(() => {
    const list = library.current;
    if (!list) return;
    // Only render whole rows. Older chats stay accessible through search.
    const observer = new ResizeObserver(([entry]) => {
      const row = parseFloat(getComputedStyle(list).getPropertyValue('--recent-height'));
      setCapacity(Math.floor(entry.contentRect.height / row));
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [ops, mobile, compact]);
  const [editingChat, setEditingChat] = useState<EditTarget>();
  const recent = [...chats].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)
    .slice(0, capacity);
  const activeChat = chats.find(c => c.id === session.id);
  const resume = session.resumable && (!chatting || !!activeChat) && !recent.some(c => c.id === session.id);
  const resumeTitle = activeChat?.title || courseName(session.courseId) || (en ? 'Draft' : '草稿');
  const pages = ops ? [...adminPages, {value:'/playground',label:t('测试对话'),glyph:Chat01Icon} as const]
    : mainPages;
  const railLabel = compact ? (en ? 'Expand sidebar' : '展开侧栏') : t('收起侧栏');
  const themeLabel = theme === 'dark' ? t("切换到浅色") : t("切换到深色");
  const links = <nav aria-label={t('主导航')}>
    {!ops && <button className="start-free" disabled={session.busy}
      aria-current={chatting && !session.courseId && (!activeChat || mobile || compact) ? 'page' : undefined}
      aria-label={general} title={general} onClick={() => open('')}>
      <HugeiconsIcon icon={NoteEditIcon} size={19} aria-hidden /><span>{general}</span>
    </button>}
    {pages.map(({value, label, glyph}) => <a key={value} href={value} title={label} aria-label={label}
      aria-current={current === value ? 'page' : undefined}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        drawer.current?.close();
        navigate(value);
      }}>
      <HugeiconsIcon icon={glyph} size={19} aria-hidden /><span>{label}</span>
    </a>)}
  </nav>;
  const search = <button className="shell-icon shell-search" aria-haspopup="dialog"
    onClick={showHistory} aria-label={t('搜索对话')} title={t('搜索对话')}>
    <HugeiconsIcon icon={Search01Icon} size={19} strokeWidth={1.8} aria-hidden />
  </button>;

  return (
    <div className={`app-shell ${ops ? 'admin-shell' : 'student-shell'} ${chatting ? 'chat-shell' : ''}`} data-compact={compact}>
      <header className="shell-header" id="app-navigation">
        {ops && <button className="shell-icon shell-menu" aria-haspopup="dialog" aria-label={t('主导航')} title={t('主导航')} onClick={() => drawer.current?.showModal()}>
          <HugeiconsIcon icon={Menu01Icon} size={21} />
        </button>}
        {(ops || !mobile) && <div className="shell-brand-row">
          <button className="shell-brand" title={ops ? t('概览') : t('学习')} onClick={() => navigate(ops ? '/admin' : '/')}>
            <HfiLogo tag={ops ? t("管理") : undefined} className="app-brand" />
          </button>
          {!ops && search}
          {!ops && <button className="shell-icon shell-collapse" onClick={() => {
            setCompact(!compact);
            try { localStorage.setItem('hfi-compact-sidebar', String(!compact)); } catch { /* Session only. */ }
          }} title={railLabel} aria-label={railLabel} aria-expanded={!compact} aria-controls="app-navigation">
            <HugeiconsIcon icon={compact ? expandRight : collapseLeft} size={20} strokeWidth={1.7} aria-hidden />
          </button>}
        </div>}
        {links}
        {!ops && mobile && search}
        {!ops && !mobile && <div className="shell-recents" inert={compact} data-populated={!!chats.length || resume}
          ref={library} role="group" aria-label={t('对话记录')}>
          {resume && capacity > 0 && <button title={resumeTitle} aria-current={chatting || undefined}
            onClick={() => navigate('/chat')}>
            <bdi className="truncate">{resumeTitle}</bdi>
          </button>}
          {recent.slice(0, Math.max(0, capacity - Number(resume))).map(item =>
            <RecentChat key={item.id} chat={item} current={chatting && session.id === item.id}
              disabled={session.busy && item.id !== session.id} busy={session.busy} edit={setEditingChat}
              open={() => item.id === session.id ? navigate('/chat') : open(item.courseId ?? '', item)} />
          )}
        </div>}
        {ops && <dialog className="shell-drawer" ref={drawer} aria-label={t('主导航')}
          onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
          <div>
            <div className="flex items-center justify-between mb-6 pl-2">
              <HfiLogo tag={ops ? t('管理') : undefined} />
              <button className="shell-icon" aria-label={t('关闭')} onClick={() => drawer.current?.close()}><HugeiconsIcon icon={Cancel01Icon} size={20} /></button>
            </div>
            {links}
          </div>
        </dialog>}
        <div className="shell-actions">
          {ops && (
            <button className="shell-icon shell-swap"
              title={t('返回学习')}
              aria-label={t('返回学习')}
              onClick={() => navigate('/')}
            >
              <HugeiconsIcon icon={ArrowLeft02Icon} size={19} />
              <span>{t('返回学习')}</span>
            </button>
          )}
          {ops && <button className="shell-icon shell-theme"
              title={themeLabel}
              aria-label={themeLabel}
              onClick={(e) => turnTheme(theme === 'dark' ? 'light' : 'dark', liquidGlass ? e.currentTarget : null)}
            >
              <HugeiconsIcon className="!size-[19px]" icon={theme === 'dark' ? Sun03Icon : Moon02Icon} strokeWidth={1.65} />
            </button>}
          <Menu key={route} open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger
              id="account-menu"
              aria-label={t("我的账号")}
              title={user?.nickname || user?.username}
              className={`!h-10 ${ops ? 'max-lg:w-10 max-lg:!px-0 lg:!px-3' : 'student-account'}`}
            >
              {user?.avatar ? <img className="size-8 shrink-0 rounded-full" src={user.avatar} alt="" />
                : ops ? <HugeiconsIcon icon={UserIcon} /> : <span className="account-initial">{Array.from(user?.nickname || user?.username || 'U')[0].toUpperCase()}</span>}
              <span className="hidden max-w-32 truncate font-bold lg:block">{user?.nickname || user?.username}</span>
              {!ops && !mobile && !compact && <HugeiconsIcon className="account-arrow" icon={ArrowUp01Icon} size={15} aria-hidden />}
            </MenuTrigger>
            <MenuContent side={ops && mobile ? 'bottom' : 'top'} align={mobile || ops ? 'end' : 'start'} sideOffset={8} className="account-options">
              {admin && !ops && <MenuItem onSelect={() => navigate('/admin')}>
                <HugeiconsIcon icon={ShieldUserIcon} />{t('管理员入口')}
              </MenuItem>}
              <MenuItem onSelect={() => navigate('/preferences')}>
                <HugeiconsIcon icon={Settings01Icon} />{t("设置")}
              </MenuItem>
              {!ops && <MenuItem onSelect={() => navigate('/usage')}>
                <HugeiconsIcon icon={ChartColumnIcon} />{t('统计')}
              </MenuItem>}
              {!mobile && <MenuItem onSelect={() => navigate('/keys')}>
                <HugeiconsIcon icon={Key01Icon} />{t('接入')}
              </MenuItem>}
              {!ops && <MenuItem onSelect={() => turnTheme(theme === 'dark' ? 'light' : 'dark', null)}>
                <HugeiconsIcon icon={theme === 'dark' ? Sun03Icon : Moon02Icon} />{themeLabel}
              </MenuItem>}
              <MenuItem onSelect={toggleLanguage}><HugeiconsIcon icon={TranslateIcon} />{language === 'en' ? '简体中文' : 'English'}</MenuItem>
              <MenuSeparator />
              <MenuItem
                className="account-logout"
                onSelect={async () => {
                  await logout();
                  client.clear();
                }}
              >
                <HugeiconsIcon icon={Logout01Icon} />{t("退出登录")}
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </header>
      <main
        ref={main}
        onScroll={event => { if (route !== '/chat') scroll.current.top = event.currentTarget.scrollTop; }}
        className={chatting ? 'min-h-0 min-w-0' : 'min-h-0 min-w-0 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-8 sm:py-6'}
      >
        <div
          className={chatting ? 'h-full' : `mx-auto ${route === '/playground' ? 'h-full' : 'min-h-full'} ${ops ? 'max-w-[1280px]' : 'max-w-[1060px]'}`}
        >
          {route === '/' && session.resumable && (!activeChat || session.busy) && (mobile || compact) && <button className="mobile-resume" onClick={() => navigate('/chat')}>
            <span>{en ? 'Resume chat' : '继续对话'}</span>
            <bdi className="truncate">{resumeTitle}</bdi>
          </button>}
          {children}
          {editingChat && <EditChatDialog target={editingChat} update={updateChat} close={() => setEditingChat(undefined)} />}
        </div>
      </main>
      <GlassToaster side={route === '/notes' && !mobile ? 'bottom' : 'top'} />
    </div>
  );
}
