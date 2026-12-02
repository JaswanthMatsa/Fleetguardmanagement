import React from 'react';
import { Gauge, Zap, Flame, Fuel, BatteryCharging } from 'lucide-react';

interface TelemetryGaugeProps {
  speed?: number;          // km/h
  rpm?: number;            // RPM
  engineTemp?: number;     // °C
  fuelLevel?: number;      // %
  batteryVoltage?: number; // V
}

export const TelemetryGauge: React.FC<TelemetryGaugeProps> = ({
  speed = 78.4,
  rpm = 2200,
  engineTemp = 89.2,
  fuelLevel = 84.5,
  batteryVoltage = 24.3
}) => {
  const ARC_LENGTH = 125.66; // pi * R (R=40)

  // Speed arc calculation (0 to 120 km/h)
  const maxSpeed = 120;
  const speedClamped = Math.min(maxSpeed, Math.max(0, speed));
  const speedProgress = speedClamped / maxSpeed;
  const speedOffset = ARC_LENGTH * (1 - speedProgress);

  // RPM arc calculation (0 to 3500 RPM)
  const maxRpm = 3500;
  const rpmClamped = Math.min(maxRpm, Math.max(0, rpm));
  const rpmProgress = rpmClamped / maxRpm;
  const rpmOffset = ARC_LENGTH * (1 - rpmProgress);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 w-full">
      {/* 1. SPEEDOMETER GAUGE */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden flex flex-col justify-between shadow-lg hover:border-cyan-500/30 transition-all">
        {/* Header Label Row */}
        <div className="w-full flex items-center justify-between text-slate-400 mb-1 z-10">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 truncate">
            <Gauge className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
            <span>CRUISING SPEED</span>
          </span>
          <span className="text-[10px] font-mono text-cyan-400/90 font-bold px-1.5 py-0.5 rounded bg-cyan-950/40 border border-cyan-800/40 flex-shrink-0">
            LIMIT 90
          </span>
        </div>

        {/* Speed Arch Dial SVG */}
        <div className="relative w-full h-[74px] flex items-end justify-center my-1">
          <svg className="w-36 h-[72px]" viewBox="0 0 100 55">
            {/* Background Track Arch */}
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke="#1e293b"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_LENGTH}`}
              strokeDashoffset="0"
            />
            {/* Active Neon Speed Arch */}
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke={speed > 90 ? '#f43f5e' : speed > 80 ? '#f59e0b' : '#06b6d4'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_LENGTH}`}
              strokeDashoffset={speedOffset}
              className="transition-all duration-300 ease-out"
            />
          </svg>
          {/* Centered Digital Value */}
          <div className="absolute inset-x-0 bottom-0.5 flex flex-col items-center justify-center">
            <span className="text-2xl font-black font-display text-white tracking-tight leading-none">
              {speed.toFixed(1)}
            </span>
            <span className="text-[10px] font-mono text-slate-400 uppercase mt-0.5">km / h</span>
          </div>
        </div>

        {/* Mini status footer */}
        <div className="w-full mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-400 z-10">
          <span>Target: 80 km/h</span>
          <span className={speed > 90 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-semibold'}>
            {speed > 90 ? 'OVERSPEED' : 'OPTIMAL'}
          </span>
        </div>
      </div>

      {/* 2. TACHOMETER / RPM GAUGE */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden flex flex-col justify-between shadow-lg hover:border-amber-500/30 transition-all">
        {/* Header Label Row */}
        <div className="w-full flex items-center justify-between text-slate-400 mb-1 z-10">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 truncate">
            <Zap className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span>ENGINE RPM</span>
          </span>
          <span className="text-[10px] font-mono text-amber-400/90 font-bold px-1.5 py-0.5 rounded bg-amber-950/40 border border-amber-800/40 flex-shrink-0">
            REDLINE 3.0k
          </span>
        </div>

        {/* RPM Arch Dial SVG */}
        <div className="relative w-full h-[74px] flex items-end justify-center my-1">
          <svg className="w-36 h-[72px]" viewBox="0 0 100 55">
            {/* Background Track Arch */}
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke="#1e293b"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_LENGTH}`}
              strokeDashoffset="0"
            />
            {/* Active Neon RPM Arch */}
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke={rpm > 2800 ? '#f43f5e' : '#f59e0b'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_LENGTH}`}
              strokeDashoffset={rpmOffset}
              className="transition-all duration-300 ease-out"
            />
          </svg>
          {/* Centered Digital Value */}
          <div className="absolute inset-x-0 bottom-0.5 flex flex-col items-center justify-center">
            <span className="text-2xl font-black font-display text-white tracking-tight leading-none">
              {rpm}
            </span>
            <span className="text-[10px] font-mono text-slate-400 uppercase mt-0.5">RPM</span>
          </div>
        </div>

        {/* Mini status footer */}
        <div className="w-full mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-400 z-10">
          <span>Gear 12 (Direct)</span>
          <span className="text-emerald-400 font-semibold">Torque Lock</span>
        </div>
      </div>

      {/* 3. FUEL LEVEL GAUGE */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between shadow-lg hover:border-emerald-500/30 transition-all">
        <div className="w-full flex items-center justify-between text-slate-400 mb-1">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 truncate">
            <Fuel className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
            <span>FUEL RESERVE</span>
          </span>
          <span className="text-xs font-mono font-bold text-white px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/40">
            {fuelLevel.toFixed(1)}%
          </span>
        </div>

        <div className="my-2.5 space-y-1.5">
          <div className="w-full h-3 bg-slate-800/80 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-500"
              style={{ width: `${fuelLevel}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>E (0%)</span>
            <span className="text-slate-300 font-semibold">Est. Range: ~720 km</span>
            <span>F (100%)</span>
          </div>
        </div>

        <div className="w-full mt-1 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Burn Rate</span>
          <span className="text-cyan-400 font-bold">-0.01% / sec</span>
        </div>
      </div>

      {/* 4. ENGINE TEMP & BATTERY VOLTAGE */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between shadow-lg hover:border-rose-500/30 transition-all">
        <div className="w-full flex items-center justify-between text-slate-400 mb-1">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 truncate">
            <Flame className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
            <span>THERMAL CORE</span>
          </span>
          <span
            className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded border ${
              engineTemp > 100
                ? 'bg-rose-950/60 border-rose-600/60 text-rose-400 animate-pulse'
                : 'bg-slate-800/60 border-slate-700/60 text-white'
            }`}
          >
            {engineTemp.toFixed(1)} °C
          </span>
        </div>

        <div className="my-2.5 space-y-1.5">
          <div className="w-full h-3 bg-slate-800/80 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                engineTemp > 98
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                  : 'bg-gradient-to-r from-cyan-500 to-emerald-400'
              }`}
              style={{ width: `${Math.min(100, (engineTemp / 110) * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>60°C</span>
            <span className="text-slate-300 font-semibold">Band 85-95°C</span>
            <span>110°C</span>
          </div>
        </div>

        <div className="w-full mt-1 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1">
            <BatteryCharging className="w-3 h-3 text-cyan-400" /> Alternator
          </span>
          <span className="text-slate-300 font-bold">{batteryVoltage.toFixed(1)} V</span>
        </div>
      </div>
    </div>
  );
};

export default TelemetryGauge;

