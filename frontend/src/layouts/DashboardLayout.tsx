import { useState, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { 
  LayoutDashboard, 
  Car, 
  LogOut, 
  Settings as SettingsIcon, 
  Users, 
  AlertTriangle, 
  ShieldCheck, 
  Map, 
  Navigation,
  Radio,
  Wifi,
  ChevronRight,
  BrainCircuit,
  Sliders
} from 'lucide-react';

export const DashboardLayout = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const navItems = [
    { path: '/', icon: LayoutDashboard, label: 'Command Center', tag: 'Live' },
    { path: '/tracking', icon: Navigation, label: 'Live GIS Cockpit', tag: '10Hz' },
    { path: '/risk', icon: BrainCircuit, label: 'Risk Intelligence', tag: 'ML' },
    { path: '/simulator', icon: Sliders, label: 'Scenario Simulator', tag: 'NEW' },
    { path: '/vehicles', icon: Car, label: 'Fleet Inventory' },
    { path: '/trips', icon: Map, label: 'Trip Logs' },
    { path: '/drivers', icon: Users, label: 'Driver Squad' },
    { path: '/incidents', icon: AlertTriangle, label: 'Safety Incidents', tag: 'AI' },
    { path: '/settings', icon: SettingsIcon, label: 'System Settings' },
  ];

  return (
    <div className="flex h-screen bg-[#070a13] text-[#f1f5f9] overflow-hidden font-sans">
      <aside className="w-72 bg-[#0c1222]/90 backdrop-blur-xl border-r border-white/10 flex flex-col z-20 shadow-2xl relative">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-500 to-transparent opacity-80" />

        <div className="p-5 border-b border-white/5 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-500/40 shadow-[0_0_16px_rgba(6,182,212,0.3)] group-hover:scale-105 transition-transform duration-300">
              <ShieldCheck className="h-5 w-5 text-cyan-400" />
              <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0c1222] animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display font-extrabold tracking-wider text-base bg-gradient-to-r from-white via-slate-100 to-cyan-300 bg-clip-text text-transparent">
                  FLEETGUARD
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono tracking-tight">ADAS & Telemetry OS</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-mono font-semibold uppercase tracking-widest text-slate-500">
            Operations & Control
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 ${
                  isActive 
                    ? 'bg-gradient-to-r from-cyan-500/20 via-cyan-500/10 to-transparent text-white font-semibold border-l-2 border-cyan-400 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1),0_0_12px_rgba(6,182,212,0.15)]' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`p-1.5 rounded-lg transition-colors ${
                    isActive ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400 group-hover:text-cyan-400 group-hover:bg-white/5'
                  }`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <span>{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.tag && (
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-semibold ${
                      isActive 
                        ? 'bg-cyan-500/20 text-cyan-300' 
                        : item.tag === 'NEW'
                        ? 'bg-purple-500/20 text-purple-300'
                        : 'bg-white/5 text-slate-400 group-hover:text-slate-300'
                    }`}>
                      {item.tag}
                    </span>
                  )}
                  <ChevronRight className={`w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all ${
                    isActive ? 'opacity-100 translate-x-0 text-cyan-400' : 'text-slate-500'
                  }`} />
                </div>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 mx-3 mb-3 rounded-xl bg-gradient-to-b from-white/[0.04] to-transparent border border-white/5 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 flex items-center gap-1.5 font-medium">
              <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" /> Edge Telemetry
            </span>
            <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 font-bold">
              ACTIVE
            </span>
          </div>
          <div className="flex justify-between items-center text-[10px] text-slate-400 font-mono">
            <span>Sync Frequency</span>
            <span className="text-slate-200">10 Hz (Real-Time)</span>
          </div>
        </div>

        <div className="p-4 border-t border-white/5 bg-[#090e1c]/80">
          <div className="flex items-center justify-between mb-3 px-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-xs font-bold text-white shadow-md">
                {user?.name?.charAt(0) || 'A'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-200 truncate">{user?.name || 'Dr. Arjun Mehta'}</p>
                <p className="text-[10px] text-cyan-400 font-mono tracking-tight uppercase">{user?.role || 'Fleet Director'}</p>
              </div>
            </div>
            <Link 
              to="/settings" 
              className="p-1.5 text-slate-400 hover:text-cyan-400 hover:bg-white/5 rounded-lg transition-colors" 
              title="Settings"
            >
              <SettingsIcon className="h-4 w-4" />
            </Link>
          </div>
          <button 
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 rounded-xl transition-all font-medium duration-200 shadow-sm"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Terminate Session</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 overflow-hidden flex flex-col bg-[#070a13] relative">
        <div className="absolute top-0 right-1/4 w-96 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-12 left-1/3 w-80 h-32 bg-blue-600/5 rounded-full blur-3xl pointer-events-none" />

        <header className="h-16 bg-[#0c1222]/80 backdrop-blur-xl border-b border-white/10 flex items-center justify-between px-6 shrink-0 z-10">
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono uppercase tracking-widest text-slate-400 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              FleetGuard AI <span className="text-slate-600">•</span> Cognitive Telematics v2.4
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono text-cyan-300">
              <span className="text-slate-500">UTC:</span>
              <span className="font-bold tracking-wider">{timeStr || '00:00:00'}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <Wifi className="w-3.5 h-3.5" />
                <span>All Telemetry Nodes Online</span>
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto relative">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
