import { t, useLanguage } from '@/lib/locale';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { courses, type ActivityAttempt, type PublicActivity } from '@hfi/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GlassMaterials } from './components/ui/GlassMaterials';
import { useGlassPress } from './components/ui/useGlassPress';
import { AppShell } from './components/layout/AppShell';
import { ChatSidebar } from './components/layout/ChatSidebar';
import { usePreferences } from './lib/preferences';
import { needsOnboarding } from './lib/coursePlan';
import { useChatHistory, type Chat } from './lib/chatHistory';
import { useAuthStore } from './lib/auth';
import { activityReturnContext, chatNotesSearch, navigate, replaceRoute, returnFromActivity, useActivityRoute, useRoute, type ActivityRoute, type RoutePath } from './lib/router';
import { activityExplanationPrompt } from './lib/activityIntent';
import { ApiKeysPage } from './pages/ApiKeysPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { LearnPage } from './pages/LearnPage';
import { UsagePage } from './pages/UsagePage';
import { LogsPage } from './pages/LogsPage';
import { PlaygroundPage, type ChatHandle } from './pages/PlaygroundPage';
import { NotesPage } from './pages/NotesPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { RoutingPage } from './pages/RoutingPage';
import { SettingsPage } from './pages/SettingsPage';
import { CourseOnboarding, PreferencesPage } from './pages/PreferencesPage';
import { UsersBillingPage } from './pages/UsersBillingPage';
import { ActivityPage } from './pages/ActivityPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10000,
      retry: 1,
    },
  },
});

function AuthenticatedView() {
  useLanguage();
  useGlassPress();
  const route = useRoute();
  const activityRoute = useActivityRoute();
  const { user, ready, hydrate } = useAuthStore();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!ready) return;
    if (!user && route !== '/' && route !== '/login' && route !== '/notes') {
      navigate('/login');
    } else if (user && route === '/login') {
      navigate('/');
    }
  }, [ready, user, route]);

  useEffect(() => {
    if (!ready || !user) return;
    if (route === '/overview') navigate(isAdmin ? '/admin' : '/');
    else if (route === '/users') navigate(isAdmin ? '/members' : '/');
    else if (route === '/logs' || route === '/advanced-logs') {
      navigate(isAdmin ? '/admin-logs' : '/');
    }
  }, [ready, user, isAdmin, route]);

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--background)] font-mono text-xs text-[var(--muted-foreground)]">
        {t("正在打开…")}
      </div>
    );
  }

  if (!user && activityRoute) return <LoginPage />;
  if (!user && route === '/') return <HomePage />;
  if (!user || route === '/login') {
    return <LoginPage />;
  }

  return <Workspace key={user.id} userId={user.id} route={route} isAdmin={isAdmin} activityRoute={activityRoute} />;
}

const mobileLayout = window.matchMedia('(width < 900px)');
function subscribeLayout(update: () => void) {
  mobileLayout.addEventListener('change', update);
  return () => mobileLayout.removeEventListener('change', update);
}

function Workspace({ userId, route, isAdmin, activityRoute }: { userId: string; route: RoutePath; isAdmin: boolean; activityRoute: ActivityRoute | null }) {
  const english = useLanguage() === 'en';
  const mobile = useSyncExternalStore(subscribeLayout, () => mobileLayout.matches);
  useLayoutEffect(() => {
    if (mobile && route === '/keys') replaceRoute('/');
  }, [mobile, route]);
  const chat = useRef<ChatHandle>(null);
  const plan = usePreferences();
  const history = useChatHistory(userId, plan.grade === 'Y10' ? plan.program : '');
  const planKey = [plan.grade, plan.program, ...plan.courseIds].join(':');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [session, setSession] = useState({ id: '', courseId: '', busy: false, resumable: false });
  const returnChat = useRef<string | undefined>(activityRoute ? activityReturnContext().chatId : undefined);
  useEffect(() => {
    if (activityRoute) {
      returnChat.current = activityReturnContext().chatId;
      return;
    }
    if (!returnChat.current || !history.ready) return;
    const id = returnChat.current;
    returnChat.current = undefined;
    if (route !== '/chat' || session.resumable || session.id === id) return;
    const previous = history.chats.find(item => item.id === id);
    if (previous) chat.current?.openChat(previous.courseId ?? '', previous);
  }, [activityRoute?.activityId, activityRoute?.attemptId, route, history.ready, history.chats, session.id, session.resumable]);
  const open = (id: string, previous?: Chat, question?: string) => {
    if (chat.current?.openChat(id, previous, question)) navigate('/chat');
  };
  const leaveActivity = () => {
    void queryClient.invalidateQueries({ queryKey: ['activity-status'] });
    returnFromActivity();
  };
  const explainActivity = (data: PublicActivity, attempt: ActivityAttempt) => {
    const question = activityExplanationPrompt(data, attempt, english);
    if (!question) return;
    void queryClient.invalidateQueries({ queryKey: ['activity-status'] });
    if (chat.current?.openActivityReview(data.activity.courseId, question)) {
      returnChat.current = undefined;
      navigate('/chat');
    }
  };
  const showHistory = () => setHistoryOpen(true);
  const renderPage = () => {
    const search = route === '/notes' ? location.search : chatNotesSearch();
    if (search !== null) {
      const id = new URLSearchParams(search).get('course');
      return <div hidden={route === '/chat'}>
        <NotesPage key={`${id}:${plan.grade}`} initialCourseId={courses.find(course => course.id === id)?.id}
          grade={plan.grade}
          onAsk={note => { if (chat.current?.openNote(note)) navigate('/chat'); }} />
      </div>;
    }
    switch (route) {
      case '/usage':
        return <UsagePage />;
      case '/chat':
        return null;
      case '/admin':
        return isAdmin ? <DashboardPage showOps /> : null;
      case '/members':
        return isAdmin ? <UsersBillingPage isAdmin /> : null;
      case '/admin-logs':
        return isAdmin ? <LogsPage showOps /> : null;
      case '/keys':
        return mobile ? null : <ApiKeysPage />;
      case '/providers':
        return isAdmin ? <ProvidersPage /> : null;
      case '/routing':
      case '/routing/pricing':
      case '/routing/rules':
        return isAdmin ? <RoutingPage tab={route === '/routing' ? 'access' : route === '/routing/pricing' ? 'models' : 'rules'} /> : null;
      case '/settings':
        return isAdmin ? <SettingsPage /> : <PreferencesPage key={planKey} userId={userId} />;
      case '/preferences':
        return <PreferencesPage key={planKey} userId={userId} />;
      case '/':
      default:
        return null;
    }
  };

  const page = renderPage();
  const testing = isAdmin && route === '/playground';
  const chatting = route === '/chat';
  const onboarding = !activityRoute && needsOnboarding(plan) && !testing &&
    (!page || chatting || route === '/notes' || route === '/preferences' || (route === '/settings' && !isAdmin));
  return (
    <><div hidden={!!activityRoute}>
    <AppShell route={!page && !testing && !chatting ? '/' : route} mobile={mobile}
      chats={history.chats} session={session} open={open} showHistory={showHistory} updateChat={async change => {
        const saved = await history.update(change);
        if (saved && change === session.id) chat.current?.openChat(session.courseId);
        return saved;
      }}>
      {onboarding && <CourseOnboarding />}
      <div hidden={!chatting || onboarding} className="h-full">
        <PlaygroundPage ref={chat} active={chatting && !onboarding && !activityRoute} diagnostics={false} onSession={setSession}
          history={history} />
      </div>
      {testing && <PlaygroundPage active={!activityRoute} diagnostics history={history} />}
      {!page && !testing && !onboarding && <div hidden={chatting}>
        <LearnPage key={planKey} plan={plan} open={open} chats={history.chats} historyFailed={history.failed} />
      </div>}
      {!onboarding && page}
      {historyOpen && !activityRoute && <ChatSidebar chats={history.chats} current={session.id} running={session.busy}
        close={() => setHistoryOpen(false)} update={history.update}
        select={previous => open(previous ? previous.courseId ?? '' : chatting ? session.courseId : '', previous)} />}
    </AppShell>
    </div>
    {activityRoute && <ActivityPage key={`${activityRoute.activityId}:${activityRoute.attemptId ?? ''}`}
      activityId={activityRoute.activityId} attemptId={activityRoute.attemptId} userId={userId}
      onBack={leaveActivity} onExplain={explainActivity} />}
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <GlassMaterials />
      <AuthenticatedView />
    </QueryClientProvider>
  );
}

export default App;
