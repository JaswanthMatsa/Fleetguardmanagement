import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Activity, AlertTriangle, BrainCircuit, Gauge, LayoutDashboard, LogOut, Map, Menu, Route, Settings, ShieldCheck, Sliders, Truck, Users } from 'lucide-react';
import { Horizon, Scene } from '../components/Scene';
import { keepSignedIn } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useLive, useLiveConnection } from '../lib/live';
import { label, short } from '../lib/format';
import { FLEET, STAFF } from '../lib/roles';

const NAV = [
  { to: '/', icon: LayoutDashboard, text: 'Overview', roles: STAFF },
  { to: '/cab', icon: Gauge, text: 'Drive', roles: ['DRIVER'] },
  { to: '/tracking', icon: Map, text: 'Live', roles: STAFF },
  { to: '/incidents', icon: AlertTriangle, text: 'Incidents', roles: STAFF },
  { to: '/trips', icon: Route, text: 'Trips', roles: [...STAFF, 'DRIVER'] },
  { to: '/vehicles', icon: Truck, text: 'Vehicles', roles: FLEET },
  { to: '/drivers', icon: Users, text: 'Drivers', roles: FLEET },
  { to: '/risk', icon: BrainCircuit, text: 'Risk', roles: STAFF },
  { to: '/simulator', icon: Sliders, text: 'Simulator', roles: STAFF },
  { to: '/settings', icon: Settings, text: 'Settings', roles: STAFF }
];

export const DashboardLayout = () => {
  useLiveConnection();
  const { user, logout } = useAuth();
  const { connected } = useLive();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => { void keepSignedIn(); const t = setInterval(keepSignedIn, 15 * 60_000); return () => clearInterval(t); }, []);

  return (
    <div className="flex h-dvh overflow-hidden">
      {open && <div className="fixed inset-0 z-[600] bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`dusk fixed inset-y-0 left-0 z-[700] flex w-56 flex-col overflow-hidden bg-surface transition-[translate,visibility] lg:visible lg:static lg:translate-x-0 ${open ? '' : 'invisible -translate-x-full'}`}>
        <Scene className="pointer-events-none absolute inset-x-0 bottom-0 h-72 w-full [mask-image:linear-gradient(transparent,#000_75%)]" />
        <div className="display relative flex h-18 items-center gap-2.5 px-5 text-2xl font-semibold">
          <ShieldCheck className="size-5 text-accent" /> FleetGuard
        </div>
        <nav aria-label="Main" className="relative flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.filter((n) => n.roles.includes(user?.role ?? '')).map(({ to, icon: Icon, text }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-lg px-3 transition-colors ${isActive ? 'bg-accent font-semibold text-on-accent' : 'text-ink-2 hover:bg-ink/5 hover:text-ink'}`
              }
            >
              <Icon className="size-[18px]" /> {text}
            </NavLink>
          ))}
        </nav>
        <div className="relative flex items-center gap-2 bg-base/75 p-4 backdrop-blur-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{short(user?.name)}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <span className={`size-1.5 rounded-full ${connected ? 'bg-good' : 'bg-bad'}`} />
              {connected ? label(user?.role) : 'Reconnecting'}
            </p>
          </div>
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-muted hover:bg-ink/5 hover:text-ink">
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 bg-surface px-4 shadow-card lg:hidden">
          <button type="button" onClick={() => setOpen(true)} aria-label="Menu" className="rounded-lg p-2 hover:bg-ink/5"><Menu className="size-5" /></button>
          <span className="display text-2xl font-semibold">FleetGuard</span>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="relative flex min-h-full flex-col">
          {pathname !== '/cab' && <Horizon />}
          <div className="relative flex flex-1 flex-col">
          <Suspense fallback={<Activity className="m-8 size-5 animate-pulse text-muted" />}>
            <Outlet />
          </Suspense>
          </div>
          </div>
        </main>
      </div>
    </div>
  );
};
