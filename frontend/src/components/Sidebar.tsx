import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Navigation,
  BrainCircuit,
  Sliders,
  Truck,
  History,
  Users,
  ShieldAlert,
  Sparkles
} from 'lucide-react';

interface SidebarProps {
  collapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = () => {
  const navItems = [
    {
      label: 'Executive Dashboard',
      to: '/',
      icon: LayoutDashboard,
      badge: null
    },
    {
      label: 'Live GIS Cockpit',
      to: '/tracking',
      icon: Navigation,
      badge: '10Hz'
    },
    {
      label: 'Risk Intelligence',
      to: '/risk',
      icon: BrainCircuit,
      badge: 'ML'
    },
    {
      label: 'Scenario Simulator',
      to: '/simulator',
      icon: Sliders,
      badge: 'NEW'
    },
    {
      label: 'Fleet Vehicles',
      to: '/vehicles',
      icon: Truck,
      badge: null
    },
    {
      label: 'Trip History',
      to: '/trips',
      icon: History,
      badge: null
    },
    {
      label: 'Driver Profiles',
      to: '/drivers',
      icon: Users,
      badge: null
    },
    {
      label: 'Incident Center',
      to: '/incidents',
      icon: ShieldAlert,
      badge: null
    }
  ];

  return (
    <aside className="w-64 border-r border-slate-800/80 bg-slate-950/70 backdrop-blur-xl flex flex-col justify-between py-5 px-3 select-none flex-shrink-0">
      <div className="space-y-6">
        <div>
          <div className="px-3 mb-2 text-[10px] font-mono font-bold tracking-widest text-slate-500 uppercase">
            Operations & Control
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all group ${
                      isActive
                        ? 'bg-gradient-to-r from-cyan-950/90 to-slate-900 border border-cyan-500/40 text-cyan-300 shadow-lg shadow-cyan-950/40'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div className="flex items-center gap-3">
                        <Icon
                          className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                            isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-cyan-300'
                          }`}
                        />
                        <span>{item.label}</span>
                      </div>
                      {item.badge && (
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase rounded ${
                            item.badge === '10Hz'
                              ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-400'
                              : item.badge === 'ML'
                              ? 'bg-purple-950/80 border border-purple-500/40 text-purple-300'
                              : 'bg-cyan-950/80 border border-cyan-500/40 text-cyan-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-800/80">
        <div className="p-3 rounded-xl bg-gradient-to-br from-slate-900/90 to-cyan-950/40 border border-slate-800">
          <div className="flex items-center gap-2 mb-1 text-cyan-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span className="text-[11px] font-bold tracking-tight">Cognitive Engine</span>
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed font-mono">
            $CH_I$ Load-Aware Intervention & Biometric Decay ($T_{`{rec}`}$) Active.
          </p>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
