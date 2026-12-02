import React from 'react';
import { Timer, CheckCircle2, Lock } from 'lucide-react';

interface RecoveryIndicatorProps {
  requiredRecoveryWindowSec?: number;
  observedAttentiveSec?: number;
  isRecovered?: boolean;
  activeStage?: number;
}

export const RecoveryIndicator: React.FC<RecoveryIndicatorProps> = ({
  requiredRecoveryWindowSec = 3.2,
  observedAttentiveSec = 0.0,
  isRecovered = true
}) => {
  const progressPct = Math.min(
    100,
    Math.round((observedAttentiveSec / Math.max(0.1, requiredRecoveryWindowSec)) * 100)
  );

  return (
    <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Timer className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
            Biometric Recovery Window (<span className="text-emerald-400">T<sub>rec</sub></span>)
          </span>
        </div>
        <span className="px-1.5 py-0.5 text-[9px] font-mono bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 rounded font-bold">
          ANTI-FLAPPING
        </span>
      </div>

      <div className="my-2 space-y-2">
        <div className="flex items-baseline justify-between">
          <div className="flex items-center gap-2">
            {isRecovered ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <Lock className="w-5 h-5 text-amber-400 animate-pulse" />
            )}
            <span className="text-sm font-bold font-mono text-white">
              {isRecovered ? 'Attentive State Nominal' : 'Alert Lock Active (Recovery in Progress)'}
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-slate-300">
            {observedAttentiveSec.toFixed(1)}s / {requiredRecoveryWindowSec.toFixed(1)}s
          </span>
        </div>

        <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
            style={{ width: `${isRecovered ? 100 : progressPct}%` }}
          />
        </div>
        <div className="flex justify-between text-[9px] font-mono text-slate-500">
          <span>0.0s continuous</span>
          <span>T<sub>rec</sub> = T<sub>base</sub> · e<sup>0.15t</sup> · (1 + σ)</span>
          <span>{requiredRecoveryWindowSec.toFixed(1)}s lock clear</span>
        </div>
      </div>

      <div className="mt-2 pt-2.5 border-t border-slate-800/80 text-[10px] font-mono text-slate-400">
        Single-frame blinks or brief glances do not clear active warnings until full T<sub>rec</sub> is met.
      </div>
    </div>
  );
};

export default RecoveryIndicator;
