import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  Activity, 
  Cpu, 
  Bell, 
  User as UserIcon, 
  Radio, 
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface HeaderProps {
  socketConnected?: boolean;
  activeIncidentsCount?: number;
  currentVehicleId?: string;
  onRefresh?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  socketConnected = true,
  activeIncidentsCount = 0,
  currentVehicleId = 'KA-01-EQ-9821',
  onRefresh
}) => {
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })
      );
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="h-16 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl px-4 md:px-6 flex items-center justify-between sticky top-0 z-50">
      <div className="flex items-center gap-4">
        <Link to="/" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 via-cyan-500 to-emerald-400 p-0.5 shadow-lg shadow-cyan-500/20 group-hover:shadow-cyan-500/40 transition-all">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <ShieldAlert className="w-5 h-5 text-cyan-400 group-hover:scale-110 transition-transform" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-black text-lg tracking-wider text-white">
                FLEET<span className="text-cyan-400">GUARD</span>
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-300">
                AI v2.4
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono tracking-tight hidden sm:block">
              Cognitive Closed-Loop Telematics
            </p>
          </div>
        </Link>

        <div className="hidden lg:flex items-center gap-2 pl-4 border-l border-slate-800">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-700/60">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-mono font-medium text-slate-300">
              Active Mission: <span className="text-cyan-400 font-bold">{currentVehicleId}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800">
          <div className="flex items-center gap-1.5" title="Socket.IO 10Hz Telemetry Stream">
            <Radio className={`w-3.5 h-3.5 ${socketConnected ? 'text-emerald-400 animate-pulse' : 'text-rose-500'}`} />
            <span className="text-[11px] font-mono text-slate-300">
              {socketConnected ? '10Hz LIVE' : 'DISCONNECTED'}
            </span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1.5" title="Edge ADAS Vision Worker Port 5050">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-[11px] font-mono text-slate-300">ADAS OK</span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1.5" title="ML Inference Engine Port 5001">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px] font-mono text-slate-300">ML ACTIVE</span>
          </div>
        </div>

        <div className="px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 hidden sm:flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-mono font-bold tracking-widest text-cyan-200">
            {currentTime || '12:00:00'} UTC
          </span>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            title="Refresh Telemetry State"
            className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        )}

        <Link
          to="/incidents"
          className="relative p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors"
        >
          <Bell className="w-4 h-4" />
          {activeIncidentsCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center animate-bounce">
              {activeIncidentsCount}
            </span>
          )}
        </Link>

        <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500/20 to-slate-800 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
            <UserIcon className="w-4 h-4" />
          </div>
          <div className="hidden xl:block text-left">
            <div className="text-xs font-semibold text-slate-200">Dr. Arjun Mehta</div>
            <div className="text-[10px] font-mono text-slate-400">Fleet Director</div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
