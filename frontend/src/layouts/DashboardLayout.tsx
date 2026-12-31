import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, Gauge, House, FlaskConical, LogOut, Map, Menu, MessageCircleQuestion, Route, Settings, ShieldCheck, Stethoscope, Truck, Users } from 'lucide-react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { GuardBuddy } from '../components/GuardBuddy';
import { Tour } from '../components/Tour';
import { Skeleton } from '../components/ui';
import { keepSignedIn } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useLive, useLiveConnection } from '../lib/live';
import { useServer } from '../lib/wake';
import { ServerNotice } from '../components/ServerNotice';
import { label, short } from '../lib/format';
import { calm, gsap, useGSAP } from '../lib/motion';
import { SEES_FLEET, SEES_ROAD } from '../lib/roles';
import { GuestBar } from '../components/GuestBar';
import { t, useLang } from '../lib/i18n';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { Atmosphere } from '../components/Atmosphere';

const NAV = [
  { group: '', items: [{ to: '/', icon: House, text: 'Home', roles: SEES_ROAD }, { to: '/cab', icon: Gauge, text: 'Drive', roles: ['DRIVER'] }] },
  { group: 'On the road', items: [{ to: '/tracking', icon: Map, text: 'Live', roles: SEES_ROAD }, { to: '/incidents', icon: AlertTriangle, text: 'Incidents', roles: SEES_ROAD }, { to: '/trips', icon: Route, text: 'Trips', roles: [...SEES_ROAD, 'DRIVER'] }] },
  { group: 'Fleet', items: [{ to: '/check', icon: Stethoscope, text: 'Vehicle check', roles: SEES_FLEET }, { to: '/vehicles', icon: Truck, text: 'Vehicles', roles: SEES_FLEET }, { to: '/drivers', icon: Users, text: 'Drivers', roles: SEES_FLEET }, { to: '/copilot', icon: MessageCircleQuestion, text: 'Ask Buddy', roles: SEES_FLEET }, { to: '/settings', icon: Settings, text: 'Settings', roles: SEES_FLEET }] }
];

const Loading = () => <div className="mx-auto w-full max-w-[1480px] space-y-5 p-4 md:p-8" role="status" aria-label="Loading"><Skeleton className="h-10 w-56" /><Skeleton className="h-64" /><div className="grid gap-5 md:grid-cols-3"><Skeleton className="h-40" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div></div>;

export const DashboardLayout = () => {
  useLiveConnection();
  const { user, logout } = useAuth();
  const { connected } = useLive();
  const { server, retry } = useServer(!connected);
  const { pathname } = useLocation();
  // Remember where the menu was opened, so that it closes by itself on every page change.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const view = useRef<HTMLDivElement>(null), main = useRef<HTMLElement>(null);
  useEffect(() => { void keepSignedIn(); const t = setInterval(keepSignedIn, 15 * 60_000); return () => clearInterval(t); }, []);
  useEffect(() => { main.current?.scrollTo({ top: 0 }); }, [pathname]);
  useGSAP(() => { if (!calm() && pathname !== '/cab') gsap.fromTo(view.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35, clearProps: 'all' }); }, [pathname]);
  const role = user?.role ?? '';
  const lang = useLang();

  return (
    <div className="flex h-dvh overflow-hidden">
      <Atmosphere />
      {open && <div className="fixed inset-0 z-[600] bg-ink/40 lg:hidden" onClick={() => setOpenAt(null)} />}
      <aside className={`fixed inset-y-0 left-0 z-[700] flex w-60 flex-col bg-base transition-[translate,visibility] lg:visible lg:static lg:z-auto lg:translate-x-0 lg:border-r lg:border-line ${open ? 'shadow-lift' : 'invisible -translate-x-full'}`}>
        <div className="display flex h-20 shrink-0 items-center gap-2.5 px-6 text-2xl font-semibold"><ShieldCheck className="size-6 text-c1" /> FleetGuard</div>
        <nav aria-label={t('Main menu')} className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 lg:mb-40 [@media(max-height:820px)]:lg:mb-28">
          {NAV.map(({ group, items }) => {
            const mine = items.filter((n) => n.roles.includes(role));
            return mine.length > 0 && (
              <div key={group}>
                {group && <p className="px-3 pb-1.5 text-xs font-medium text-muted">{t(group)}</p>}
                {mine.map(({ to, icon: Icon, text }) => (
                  <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpenAt(null)} className={({ isActive }) => `flex h-10 items-center gap-3 rounded-xl px-3 transition-colors ${isActive ? 'bg-sand font-semibold text-ink' : 'text-ink-2 hover:bg-sand/60 hover:text-ink'}`}>
                    <Icon className="size-[18px]" /> {t(text)}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="shrink-0 border-t border-line px-4 pt-3 max-lg:hidden"><LanguageSwitch /></div>
        <div className="flex items-center gap-1 p-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{short(user?.name)}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted"><span className={`size-1.5 rounded-full ${connected ? 'bg-good' : 'bg-bad'}`} />{connected ? label(role) : t('Reconnecting')}</p>
          </div>
          {SEES_FLEET.includes(role) && <NavLink to="/research" aria-label={t('Research')} title={t('Research')} onClick={() => setOpenAt(null)} className={({ isActive }) => `rounded-lg p-2 hover:bg-sand hover:text-ink ${isActive ? 'bg-sand text-ink' : 'text-muted'}`}><FlaskConical className="size-4" /></NavLink>}
          <button type="button" onClick={logout} aria-label={t('Sign out')} title={t('Sign out')} className="rounded-lg p-2 text-muted hover:bg-sand hover:text-ink"><LogOut className="size-4" /></button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-base px-4 lg:hidden">
          <button type="button" onClick={() => setOpenAt(pathname)} aria-label={t('Menu')} className="rounded-lg p-2 hover:bg-sand"><Menu className="size-5" /></button>
          <span className="display flex-1 text-2xl font-semibold">FleetGuard</span>
          <LanguageSwitch className="max-w-32" />
        </header>
        {role === 'GUEST' && <GuestBar />}
        <main id="main" ref={main} className="flex-1 overflow-y-auto overflow-x-hidden">
          <ServerNotice server={server} retry={retry} className="mx-4 mt-4 md:mx-8" />
          <div ref={view} className="flex min-h-full flex-col">
            <ErrorBoundary key={pathname + lang}><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary>
          </div>
        </main>
      </div>
      {SEES_FLEET.includes(role) && <ErrorBoundary quiet><GuardBuddy /></ErrorBoundary>}
      {SEES_FLEET.includes(role) && <ErrorBoundary quiet><Tour /></ErrorBoundary>}
    </div>
  );
};
