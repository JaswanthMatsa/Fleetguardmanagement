import React from 'react';
import { Sparkles } from 'lucide-react';

interface RiskGaugeProps {
  riskScorePct?: number;
  riskLevel?: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  recommendedAction?: string;
  featureContributions?: { factor: string; impact: number; status: string }[];
}

export const RiskGauge: React.FC<RiskGaugeProps> = ({
  riskScorePct = 14.5,
  riskLevel = 'LOW',
  recommendedAction = 'Nominal Driving Parameters • Safe Operation',
  featureContributions = [
    { factor: 'Driver Fatigue (EAR)', impact: 0.04, status: 'NORMAL' },
    { factor: 'Cruising Speed', impact: 0.18, status: 'NORMAL' },
    { factor: 'Night Factor', impact: 0.02, status: 'NORMAL' }
  ]
}) => {
  const getRiskColor = (level: string) => {
    switch (level) {
      case 'CRITICAL':
        return {
          stroke: '#f43f5e',
          badgeBg: 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
        };
      case 'HIGH':
        return {
          stroke: '#f59e0b',
          badgeBg: 'bg-amber-500/20 border-amber-500 text-amber-300'
        };
      case 'MODERATE':
        return {
          stroke: '#eab308',
          badgeBg: 'bg-yellow-500/20 border-yellow-500 text-yellow-300'
        };
      default:
        return {
          stroke: '#10b981',
          badgeBg: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
        };
    }
  };

  const style = getRiskColor(riskLevel);
  const strokeDash = (riskScorePct / 100) * 188.5;

  return (
    <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-purple-400" />
          <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
            Predictive ML Risk Index
          </span>
        </div>
        <div className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${style.badgeBg}`}>
          {riskLevel} RISK
        </div>
      </div>

      <div className="flex items-center gap-4 my-2">
        <div className="relative w-20 h-20 flex items-center justify-center flex-shrink-0">
          <svg className="w-20 h-20 -rotate-90 transform" viewBox="0 0 70 70">
            <circle
              cx="35"
              cy="35"
              r="30"
              fill="none"
              stroke="#1e293b"
              strokeWidth="6"
            />
            <circle
              cx="35"
              cy="35"
              r="30"
              fill="none"
              stroke={style.stroke}
              strokeWidth="6"
              strokeDasharray={`${strokeDash} 188.5`}
              strokeLinecap="round"
              className="transition-all duration-500 ease-out"
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="text-lg font-black font-display text-white">
              {riskScorePct.toFixed(0)}%
            </span>
            <span className="text-[8px] font-mono text-slate-400 uppercase -mt-1">P(Risk)</span>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-200 leading-snug">
            {recommendedAction}
          </p>
          <p className="text-[10px] font-mono text-slate-400">
            GradientBoosting Ensemble • 10Hz Inference
          </p>
        </div>
      </div>

      <div className="mt-2 pt-3 border-t border-slate-800/80 space-y-1.5">
        <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center justify-between">
          <span>Top Contributing Factors</span>
          <span>SHAP Impact</span>
        </div>
        {featureContributions.slice(0, 3).map((item, idx) => (
          <div key={idx} className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-slate-300 flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${item.status === 'ELEVATED' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              {item.factor}
            </span>
            <span className={item.status === 'ELEVATED' ? 'text-amber-400 font-bold' : 'text-slate-400'}>
              +{(item.impact * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default RiskGauge;
