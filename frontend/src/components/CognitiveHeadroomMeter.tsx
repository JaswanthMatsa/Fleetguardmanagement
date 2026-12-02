import React from 'react';
import { BrainCircuit, ShieldAlert, TrendingDown, Clock, Activity, AlertTriangle } from 'lucide-react';

interface CHISample {
  timestamp: number;
  chI: number;
}

interface CognitiveHeadroomMeterProps {
  headroomIndex?: number;
  headroomLevel?: 'OPTIMAL' | 'MODERATE' | 'LOW' | 'CRITICAL_STRAIN';
  isSuppressed?: boolean;
  suppressionReason?: string;
  ear?: number;
  mar?: number;
  steerRate?: number;
  latAccel?: number;
  // Predictive Time-to-Critical Forecasting Props (Section 12)
  predictedSecondsToCritical?: number | null;
  forecastConfidence?: number;
  forecastSlope?: number | null;
  forecastActive?: boolean;
  forecastTier?: string;
  forecastDelayed?: boolean;
  delayReason?: string;
  recentHistory?: CHISample[];
  // Stage 1 Macro Fatigue Props
  macroMfi?: number;
  macroState?: string;
  forecastTargetThreshold?: number;
  macroAdvisoryEmitted?: boolean;
}

export const CognitiveHeadroomMeter: React.FC<CognitiveHeadroomMeterProps> = ({
  headroomIndex = 0.82,
  headroomLevel = 'OPTIMAL',
  isSuppressed = false,
  suppressionReason,
  ear = 0.31,
  mar = 0.14,
  steerRate = 1.5,
  latAccel = 0.04,
  predictedSecondsToCritical = null,
  forecastConfidence = 0.0,
  forecastSlope = null,
  forecastActive = false,
  forecastTier = 'NONE',
  forecastDelayed = false,
  delayReason,
  recentHistory = [],
  macroMfi = 0.0,
  macroState = 'INACTIVE',
  forecastTargetThreshold = 0.30,
  macroAdvisoryEmitted = false
}) => {
  const ocularStrainPct = Math.round(0.4 * (1.0 - Math.min(1.0, ear)) * 100);
  const oralStrainPct = Math.round(0.2 * Math.min(1.0, mar) * 100);
  const steerStrainPct = Math.round(0.3 * (Math.min(30, steerRate) / 30) * 100);
  const latStrainPct = Math.round(0.1 * (Math.min(0.4, latAccel) / 0.4) * 100);

  const getLevelBadge = (level: string) => {
    switch (level) {
      case 'CRITICAL_STRAIN':
        return {
          label: 'CRITICAL STRAIN (CH_I < 0.30)',
          color: 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
        };
      case 'LOW':
        return {
          label: 'LOW HEADROOM (CH_I < 0.45)',
          color: 'bg-amber-500/20 border-amber-500 text-amber-300'
        };
      case 'MODERATE':
        return {
          label: 'MODERATE HEADROOM',
          color: 'bg-yellow-500/20 border-yellow-500 text-yellow-300'
        };
      default:
        return {
          label: 'OPTIMAL AVAILABILITY (CH_I >= 0.60)',
          color: 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300'
        };
    }
  };

  const badge = getLevelBadge(headroomLevel);

  // Format predicted seconds to minutes and seconds format (e.g. "3m 20s" or "45s")
  const formatTimeToCritical = (seconds: number | null): string => {
    if (seconds === null || seconds === undefined) {
      return 'No critical decline forecast';
    }
    if (seconds <= 0) {
      return 'Critical threshold reached (0s)';
    }
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) {
      return `Estimated ${mins}m ${secs.toString().padStart(2, '0')}s to critical threshold`;
    }
    return `Estimated ${secs}s to critical threshold`;
  };

  // Confidence label and styling
  const getConfidenceBadge = (confidence: number) => {
    if (confidence >= 0.70) {
      return { text: 'High', color: 'text-emerald-400 bg-emerald-950/60 border-emerald-500/30' };
    }
    if (confidence >= 0.40) {
      return { text: 'Medium', color: 'text-amber-400 bg-amber-950/60 border-amber-500/30' };
    }
    return { text: 'Low', color: 'text-slate-400 bg-slate-800 border-slate-700' };
  };

  const confidenceBadge = getConfidenceBadge(forecastConfidence);

  // Generate SVG points for the sparkline trend
  const renderSparkline = () => {
    const width = 280;
    const height = 48;
    const padding = 4;

    // Default points if history is empty
    let points: { x: number; y: number }[] = [];
    if (recentHistory && recentHistory.length > 1) {
      const minX = recentHistory[0].timestamp;
      const maxX = recentHistory[recentHistory.length - 1].timestamp;
      const rangeX = Math.max(1, maxX - minX);

      points = recentHistory.map((pt) => {
        const x = padding + ((pt.timestamp - minX) / rangeX) * (width - 2 * padding);
        // Map CH_I [0.0 - 1.0] to SVG Y [height - padding, padding]
        const clampedY = Math.max(0, Math.min(1, pt.chI));
        const y = height - padding - clampedY * (height - 2 * padding);
        return { x, y };
      });
    } else {
      // Synthetic nominal sparkline based on current value
      const yVal = height - padding - Math.max(0, Math.min(1, headroomIndex)) * (height - 2 * padding);
      points = [
        { x: padding, y: yVal },
        { x: width / 2, y: yVal },
        { x: width - padding, y: yVal }
      ];
    }

    const pathD = points.reduce((acc, pt, idx) => {
      return idx === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`;
    }, '');

    // Critical or Shifted Target threshold line
    const activeThreshold = macroState === 'ADVISORY_ACTIVE' ? (forecastTargetThreshold ?? 0.40) : 0.30;
    const critY = height - padding - activeThreshold * (height - 2 * padding);

    return (
      <svg className="w-full h-12 overflow-visible" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <linearGradient id="sparklineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Target / Critical Threshold Dashed Line */}
        <line
          x1={padding}
          y1={critY}
          x2={width - padding}
          y2={critY}
          stroke={macroState === 'ADVISORY_ACTIVE' ? '#fbbf24' : '#f43f5e'}
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.75"
        />
        <text
          x={width - padding - 2}
          y={critY - 2}
          fill={macroState === 'ADVISORY_ACTIVE' ? '#fbbf24' : '#f43f5e'}
          fontSize="7"
          fontFamily="monospace"
          textAnchor="end"
          opacity="0.8"
        >
          {macroState === 'ADVISORY_ACTIVE' ? `Target: ${activeThreshold.toFixed(2)}` : 'Crit: 0.30'}
        </text>

        {/* CH_I Historical Trajectory Line */}
        <path
          d={pathD}
          fill="none"
          stroke={forecastActive && forecastSlope && forecastSlope < -0.001 ? '#fbbf24' : '#22d3ee'}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Current Endpoint Dot */}
        {points.length > 0 && (
          <circle
            cx={points[points.length - 1].x}
            cy={points[points.length - 1].y}
            r="3"
            fill="#22d3ee"
            className="animate-pulse"
          />
        )}
      </svg>
    );
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
            Cognitive Headroom (<span className="text-cyan-400">CH<sub>I</sub></span>)
          </span>
        </div>
        <span className="px-1.5 py-0.5 text-[9px] font-mono bg-slate-800 border border-slate-700 text-slate-300 rounded font-semibold">
          CLOSED-LOOP FORECAST
        </span>
      </div>

      {/* Stage 1 Macro Fatigue Yellow Status Badge */}
      {macroState === 'ADVISORY_ACTIVE' && (
        <div className="mb-2 p-2 rounded-xl bg-amber-500/15 border border-amber-500/50 text-amber-300 text-xs font-mono flex items-center justify-between shadow-[0_0_12px_rgba(245,158,11,0.2)] animate-pulse">
          <div className="flex items-center gap-1.5 font-bold text-[10px] uppercase">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            <span>Fatigue Accumulating (Stage 1 Active)</span>
          </div>
          <div className="flex items-center gap-1.5">
            {macroAdvisoryEmitted && (
              <span className="text-[8px] px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 font-bold uppercase tracking-wider">
                Voice Emitted
              </span>
            )}
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/60 font-black">
              TARGET SHIFT: {(forecastTargetThreshold ?? 0.40).toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Main CH_I Metric and Bar */}
      <div className="my-1.5 space-y-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-black font-display text-white tracking-tight">
            {headroomIndex.toFixed(3)}
          </span>
          <div className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${badge.color}`}>
            {badge.label}
          </div>
        </div>

        <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800 flex">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              headroomIndex < 0.35
                ? 'bg-gradient-to-r from-rose-500 to-amber-500'
                : headroomIndex < 0.60
                ? 'bg-gradient-to-r from-amber-500 to-cyan-400'
                : 'bg-gradient-to-r from-cyan-500 to-emerald-400'
            }`}
            style={{ width: `${Math.min(100, headroomIndex * 100)}%` }}
          />
        </div>
        <div className="flex justify-between text-[9px] font-mono text-slate-500">
          <span>0.0 (Total Load)</span>
          <span>Threshold: 0.30</span>
          <span>1.0 (Max Capacity)</span>
        </div>
      </div>

      {/* Section 12: Predictive Time-to-Critical & Trend Sparkline */}
      <div className="my-2 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className={`w-3.5 h-3.5 ${forecastActive ? 'text-amber-400 animate-pulse' : 'text-slate-500'}`} />
            <span className="font-bold">Time-to-Critical:</span>
          </div>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            forecastActive
              ? predictedSecondsToCritical !== null && predictedSecondsToCritical <= 60
                ? 'text-rose-300 bg-rose-950/70 border border-rose-500/50 animate-pulse'
                : 'text-amber-300 bg-amber-950/70 border border-amber-500/50'
              : 'text-slate-400 bg-slate-900 border border-slate-800'
          }`}>
            {formatTimeToCritical(forecastActive ? predictedSecondsToCritical : null)}
          </span>
        </div>

        {/* Sparkline Graph */}
        <div className="pt-1">
          <div className="flex items-center justify-between text-[9px] font-mono text-slate-500 mb-0.5">
            <span className="flex items-center gap-1">
              <Activity className="w-2.5 h-2.5 text-cyan-400" />
              Rolling CH_I Trajectory (75s window)
            </span>
            {forecastSlope !== null && forecastSlope !== undefined && (
              <span>Slope: {forecastSlope.toFixed(4)}/s</span>
            )}
          </div>
          {renderSparkline()}
        </div>

        {/* Forecast Confidence & Proactive Tier Status */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px] font-mono">
          <div className="flex items-center gap-1">
            <span className="text-slate-400">Confidence:</span>
            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${confidenceBadge.color}`}>
              {confidenceBadge.text} ({(forecastConfidence * 100).toFixed(0)}%)
            </span>
          </div>

          {forecastActive && forecastTier !== 'NONE' && (
            <div className="flex items-center gap-1 text-[9px] font-bold text-cyan-300">
              <TrendingDown className="w-3 h-3 text-amber-400" />
              <span>{forecastTier.replace('_', ' ')}</span>
            </div>
          )}
        </div>
      </div>

      {/* Stage 1: 10-Minute Macro Fatigue Index (MFI) Gauge */}
      <div className="my-1.5 p-2 rounded-xl bg-slate-950/70 border border-slate-800/90 text-xs font-mono space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-slate-300 flex items-center gap-1 font-bold">
            <Activity className="w-3 h-3 text-amber-400" />
            10-Min Macro Fatigue Index (MFI)
          </span>
          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
            macroMfi >= 0.65
              ? 'bg-amber-950/90 border-amber-500/60 text-amber-300 animate-pulse'
              : macroMfi >= 0.55
              ? 'bg-yellow-950/70 border-yellow-500/40 text-yellow-300'
              : 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
          }`}>
            {(macroMfi * 100).toFixed(1)}% • {macroState === 'ADVISORY_ACTIVE' ? 'ADVISORY ACTIVE (0.40 TARGET)' : macroMfi >= 0.55 ? 'HYSTERESIS' : 'NOMINAL'}
          </span>
        </div>

        {/* 3-Zone MFI Progress Bar */}
        <div className="relative w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden flex">
          <div className="h-full bg-emerald-500/25 w-[55%]" title="Nominal Zone (0 - 0.55)" />
          <div className="h-full bg-yellow-500/30 w-[10%]" title="Hysteresis Dwell Zone (0.55 - 0.65)" />
          <div className="h-full bg-amber-500/35 w-[35%]" title="Advisory Active Zone (0.65 - 1.00)" />
          <div
            className={`absolute top-0 bottom-0 left-0 transition-all duration-300 rounded-full ${
              macroMfi >= 0.65
                ? 'bg-gradient-to-r from-yellow-400 to-amber-500 shadow-[0_0_8px_#f59e0b]'
                : macroMfi >= 0.55
                ? 'bg-gradient-to-r from-emerald-400 to-yellow-400'
                : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, macroMfi * 100))}%` }}
          />
        </div>
        <div className="flex justify-between text-[8px] text-slate-500 font-mono">
          <span>0.00 Nominal</span>
          <span>0.55 Reset</span>
          <span className="text-amber-400 font-bold">0.65 Advisory ON</span>
          <span>1.00</span>
        </div>
      </div>

      {/* High-Workload Gating Delay Alert */}
      {forecastDelayed && (
        <div className="my-1.5 p-2 rounded-xl bg-amber-950/50 border border-amber-500/50 text-amber-200 text-xs font-mono flex items-start gap-2 animate-pulse">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-amber-400" />
          <div>
            <div className="font-bold text-[10px] uppercase">Workload Gate: Escalation Delayed</div>
            <div className="text-[9px] text-amber-300/80 leading-tight">
              {delayReason || 'Proactive alert delayed during high-workload maneuver.'}
            </div>
          </div>
        </div>
      )}

      {/* Reactive Startle Hazard Suppression (Path A) */}
      {isSuppressed && (
        <div className="my-1.5 p-2 rounded-xl bg-purple-950/40 border border-purple-500/40 text-purple-300 text-xs font-mono flex items-start gap-2">
          <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-purple-400" />
          <div>
            <div className="font-bold text-[10px] uppercase">Startle Reflex Suppression Active</div>
            <div className="text-[9px] text-purple-200/80 leading-tight">
              {suppressionReason || 'Acoustic siren suppressed during high kinematic maneuver.'}
            </div>
          </div>
        </div>
      )}

      {/* Bio-Kinematic Partial Strains */}
      <div className="mt-2 pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-1.5 text-[9px] font-mono">
        <div className="p-1.5 rounded-lg bg-slate-950/60 border border-slate-800 flex justify-between items-center">
          <span className="text-slate-400">Ocular (EAR)</span>
          <span className="font-bold text-cyan-300">{ocularStrainPct}%</span>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-950/60 border border-slate-800 flex justify-between items-center">
          <span className="text-slate-400">Yawn (MAR)</span>
          <span className="font-bold text-amber-300">{oralStrainPct}%</span>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-950/60 border border-slate-800 flex justify-between items-center">
          <span className="text-slate-400">Steering Velocity</span>
          <span className="font-bold text-purple-300">{steerStrainPct}%</span>
        </div>
        <div className="p-1.5 rounded-lg bg-slate-950/60 border border-slate-800 flex justify-between items-center">
          <span className="text-slate-400">Lateral G</span>
          <span className="font-bold text-emerald-300">{latStrainPct}%</span>
        </div>
      </div>
    </div>
  );
};

export default CognitiveHeadroomMeter;
