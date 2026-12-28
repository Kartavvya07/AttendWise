import { ProfileIcon } from '@/components/ui/profile-icon';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Landing } from '@/components/Landing';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Menu } from '@base-ui/react/menu';
import {
  LayoutDashboard,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  Award,
  Ellipsis,
  LogIn,
} from 'lucide-react';
import { AttendanceProvider, useAttendance, type ServerSemester } from '@/lib/useAttendance';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { Button } from '@/components/ui/button';
import { api } from '@/src/lib/api';

const Dashboard = lazy(() => import('@/components/Dashboard').then((module) => ({ default: module.Dashboard })));
const Subjects = lazy(() => import('@/components/Subjects').then((module) => ({ default: module.Subjects })));
const Timetable = lazy(() => import('@/components/Timetable').then((module) => ({ default: module.Timetable })));
const CalendarPlanner = lazy(() => import('@/components/CalendarPlanner').then((module) => ({ default: module.CalendarPlanner })));
const CertificationVault = lazy(() => import('@/components/CertificationVault').then((module) => ({ default: module.CertificationVault })));
const Settings = lazy(() => import('@/components/Settings').then((module) => ({ default: module.Settings })));
const AuthModal = lazy(() => import('@/components/AuthModal').then((module) => ({ default: module.AuthModal })));
const Onboarding = lazy(() => import('@/components/Onboarding').then((module) => ({ default: module.Onboarding })));

type OnboardingStatus = { pending: boolean; semester: ServerSemester | null; extractionAvailable: boolean };

function AppHeader({ openAuth, settings, dashboard }: { dashboard: boolean; settings?: () => void; openAuth: (mode: 'login' | 'register') => void }) {
  const { user, isLoading, logout } = useAuth();

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 sm:pb-1">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <div className="flex size-8 sm:size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <CalendarCheck className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <h1 className="text-lg min-[360px]:text-xl sm:text-2xl font-extrabold tracking-tight">AttendWise</h1>
        </div>
      </div>

      <div className="flex min-w-0 max-w-full items-center gap-2">
        <ThemeToggle />
        {isLoading ? (
          <div className="h-9 w-24 bg-muted animate-pulse rounded-lg" />
        ) : user ? (
          <Menu.Root>
            <Menu.Trigger aria-label="Account menu" className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-teal-950 hover:bg-teal-100 focus-visible:ring-2">
              <ProfileIcon />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner className="z-50" align="end" sideOffset={8}>
                <Menu.Popup className="w-60 max-w-[var(--available-width)] rounded-xl border bg-card p-2 text-sm shadow-lg">
                  <div className="wrap-anywhere border-b p-3"><strong>{user.displayName}</strong><p className="text-muted-foreground">{user.email}</p></div>
                  {settings && <Menu.Item className="menu-option" onClick={settings}>Settings</Menu.Item>}
                  <Menu.Item className="menu-option" onClick={logout}>Sign out</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => openAuth('login')} className="h-11 gap-1.5 px-2 text-xs sm:px-3 sm:h-8">
              <LogIn className="hidden sm:block w-3.5 h-3.5" />
              Sign In
            </Button>
            {!dashboard && <Button variant="outline" size="sm" onClick={() => openAuth('register')} className="h-11 px-2 text-xs sm:px-3 sm:h-8">
              Sign Up
            </Button>}
          </div>
        )}
      </div>
    </header>
  );
}

const pages = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'subjects', label: 'Subjects', icon: BookOpen },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays },
  { id: 'planner', label: 'Planner', icon: CalendarRange },
  { id: 'vault', label: 'Certificates', icon: Award },
];
const more = { id: 'more', label: 'More', icon: Ellipsis };
const navItem = 'flex min-h-12 min-w-14 grow flex-col items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold lg:flex-row lg:gap-1.5 lg:text-sm';
const navButton = navItem + ' cursor-pointer text-muted-foreground hover:bg-muted focus-visible:outline-2 aria-[current=page]:bg-secondary aria-[current=page]:text-teal-950 aria-[current=page]:shadow-[inset_0_-2px_#176d66]';

function MainNavigation({ active, navigate }: { active: string; navigate: (id: string) => void }) {
  const navigation = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);

  useLayoutEffect(() => {
    const nav = navigation.current!;
    const mobile = window.matchMedia('(width < 640px)');
    const root = document.documentElement;
    const bar = row.current!;
    const sample = measure.current!;
    // Measure the actual labels so font loading, zoom and rotation all update the menu.
    const fit = () => {
      if (mobile.matches) {
        root.style.setProperty('--mobile-nav-height', nav.offsetHeight + 'px');
        setCount(3);
        return;
      }
      root.style.removeProperty('--mobile-nav-height');
      const widths = Array.from(sample.children, (item: Element) => item.getBoundingClientRect().width);
      const moreWidth = widths.pop()!;
      const gap = parseFloat(getComputedStyle(bar).columnGap);
      const available = bar.getBoundingClientRect().width;
      let total = widths.reduce((sum, width) => sum + width, gap * (widths.length - 1));
      if (total > available) {
        total += moreWidth + gap;
        while (widths.length && total > available) total -= widths.pop()! + gap;
      }
      setCount(widths.length);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(nav, { box: 'border-box' });
    observer.observe(bar);
    for (const item of sample.children) observer.observe(item);
    mobile.addEventListener('change', fit);
    return () => {
      observer.disconnect();
      mobile.removeEventListener('change', fit);
      root.style.removeProperty('--mobile-nav-height');
    };
  }, []);

  const overflow = pages.slice(count);
  const current = overflow.find(page => page.id === active);
  return (
    <nav ref={navigation} aria-label="Main navigation" className="main-navigation mb-4 sm:mb-8">
      <div className="relative rounded-xl border border-slate-400 bg-card p-1.5">
        <div aria-hidden="true" className="invisible absolute inset-0 overflow-hidden">
          <div ref={measure} className="flex w-max">
            {[...pages, more].map(({ id, label, icon: Icon }) => (
              <span key={id} className={navItem}><Icon className="size-5" />{label}</span>
            ))}
          </div>
        </div>
        <div ref={row} className="nav-row flex gap-1">
          {pages.slice(0, count).map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={navButton} aria-current={active === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon className="size-5" />{label}
            </button>
          ))}
          {overflow.length > 0 && (
            <Menu.Root>
              <Menu.Trigger className={navButton} aria-current={current ? 'page' : undefined}>
                <Ellipsis className="size-5" />More
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="end" sideOffset={8} className="z-50">
                  <Menu.Popup className="max-h-[var(--available-height)] w-48 max-w-[var(--available-width)] overflow-y-auto rounded-xl border bg-card p-1.5 text-card-foreground shadow-lg outline-none">
                    {overflow.map(({ id, label, icon: Icon }) => (
                      <Menu.Item key={id} onClick={() => navigate(id)} aria-current={active === id ? 'page' : undefined}
                        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium outline-none data-highlighted:bg-muted aria-[current=page]:bg-secondary aria-[current=page]:text-teal-950 aria-[current=page]:shadow-[inset_0_-2px_#176d66]">
                        <Icon className="size-5" />{label}
                      </Menu.Item>
                    ))}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
        </div>
      </div>
    </nav>
  );
}

function MainContent() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const { user, isLoading, sessionExpired } = useAuth();
  const [demo, setDemo] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | null>(null);
  const { refreshData, setSelectedSubjectId } = useAttendance();
  const userId = user?.id;
  const showSubjects = () => {
    setSelectedSubjectId(null);
    setActiveTab('subjects');
  };
  const [setup, setSetup] = useState<{ userId: string; status?: OnboardingStatus; error?: boolean }>();
  const [setupAttempt, setSetupAttempt] = useState(0);

  useEffect(() => {
    if (!userId) {
      setSetup(undefined);
      setActiveTab(tab => tab === 'settings' ? 'dashboard' : tab);
      return;
    }
    let current = true;
    api.get<OnboardingStatus>('/api/onboarding').then(
      (status) => { if (current) setSetup({ userId, status }); },
      () => { if (current) setSetup({ userId, error: true }); },
    );
    return () => { current = false; };
  }, [userId, setupAttempt]);

  useEffect(() => {
    if (sessionExpired) setAuthMode('login');
  }, [sessionExpired]);

  const authDialog = authMode && (
    <AuthModal isOpen onClose={() => setAuthMode(null)} defaultMode={authMode} />
  );

  if (isLoading) return <p className="mx-auto max-w-6xl px-5 py-6 text-sm text-muted-foreground" role="status">Opening AttendWise...</p>;

  if (!user && !demo) {
    return (
      <>
        <Landing openAuth={setAuthMode} openDemo={() => {
          setActiveTab('dashboard');
          setDemo(true);
          window.scrollTo(0, 0);
        }} />
        <Suspense fallback={null}>{authDialog}</Suspense>
      </>
    );
  }

  return (
    <div className="app-shell min-h-dvh bg-background text-foreground [--app-gutter:--spacing(4)] sm:[--app-gutter:--spacing(8)]">
      <div className="mx-auto w-full min-w-0 max-w-6xl space-y-3 sm:space-y-5">
        <AppHeader dashboard={activeTab === 'dashboard'} openAuth={setAuthMode} settings={setup?.status && !setup.status.pending ? () => setActiveTab('settings') : undefined} />
        <Suspense fallback={null}>{authDialog}</Suspense>
        {!user && <Button variant="ghost" size="sm" onClick={() => setDemo(false)}>Back to home</Button>}

        <main>
          <Suspense fallback={<p className="status-block" role="status">Loading...</p>}>
          {userId && (setup?.userId !== userId || setup.error) ? (
            setup?.userId === userId && setup.error ? (
              <div className="status-block">
                <p role="alert">Couldn’t check your semester setup.</p>
                <Button onClick={() => { setSetup(undefined); setSetupAttempt((attempt) => attempt + 1); }}>Try again</Button>
              </div>
            ) : <p className="status-block" role="status">Checking your semester setup…</p>
          ) : userId && setup?.status?.pending ? (
            <Onboarding semester={setup.status.semester} extractionAvailable={setup.status.extractionAvailable}
              onDone={async (semesterId) => {
                await refreshData(semesterId);
                setActiveTab('dashboard');
                setSetup((current) => current?.userId === userId && current.status
                  ? { userId, status: { ...current.status, pending: false } }
                  : current);
              }} />
          ) : (
          <>
            <MainNavigation active={activeTab} navigate={id => {
              setSelectedSubjectId(null);
              setActiveTab(id);
              if (window.matchMedia('(width < 640px)').matches) window.scrollTo(0, 0);
            }} />

            {activeTab === 'dashboard' && <div className="text-sm">
              <Dashboard openAuth={setAuthMode} onNavigateTab={setActiveTab} />
            </div>}

            {activeTab === 'subjects' && <div className="text-sm">
              <Subjects onNavigateTab={setActiveTab} />
            </div>}

            {activeTab === 'timetable' && <div className="text-sm">
              <Timetable onSubjects={showSubjects} />
            </div>}

            {activeTab === 'planner' && <div className="text-sm">
              <CalendarPlanner onSubjects={showSubjects} />
            </div>}

            {activeTab === 'vault' && <div className="text-sm">
              {user ? (
                <CertificationVault key={user.id} />
              ) : !isLoading && (
                <div className="status-block">
                  <h2 className="page-heading">Certificates</h2>
                  {sessionExpired && <p>Your session expired. Sign in to return to your certificates.</p>}
                  <Button onClick={() => setAuthMode('login')}>Sign in</Button>
                </div>
              )}
            </div>}

            {user && activeTab === 'settings' && <div className="text-sm">
              <h2 className="mb-4 page-heading">Settings</h2>
              <Settings onSubjects={showSubjects} />
            </div>}
          </>
          )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AttendanceProvider>
        <MainContent />
      </AttendanceProvider>
    </AuthProvider>
  );
}
