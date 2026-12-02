import React from 'react';
import { Volume2, Vibrate, Eye } from 'lucide-react';

interface InterventionPanelProps {
  recommendedIntervention?: 'LEVEL_1_VISUAL' | 'LEVEL_2_HAPTIC' | 'LEVEL_3_ACOUSTIC_EMERGENCY' | 'NONE';
  isSuppressed?: boolean;
}

export const InterventionPanel: React.FC<InterventionPanelProps> = ({
  recommendedIntervention = 'NONE'
}) => {
  const levels = [
    {
      id: 'LEVEL_1_VISUAL',
      label: 'Level 1: Visual HUD Cue',
      desc: 'Yellow HUD Border • Gentle Optical Nudge',
      icon: Eye,
      active: recommendedIntervention === 'LEVEL_1_VISUAL',
      color: 'border-yellow-500 bg-yellow-950/40 text-yellow-300'
    },
    {
      id: 'LEVEL_2_HAPTIC',
      label: 'Level 2: Haptic Steering Pulse',
      desc: 'Seat Vibration & Steering Wheel Pulse • 800Hz Beeper',
      icon: Vibrate,
      active: recommendedIntervention === 'LEVEL_2_HAPTIC',
      color: 'border-amber-500 bg-amber-950/40 text-amber-300'
    },
    {
      id: 'LEVEL_3_ACOUSTIC_EMERGENCY',
      label: 'Level 3: Acoustic Siren & Rest Lock',
      desc: '120dB Continuous Emergency Siren & Ops Alert',
      icon: Volume2,
      active: recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY',
      color: 'border-rose-500 bg-rose-950/40 text-rose-300 animate-pulse'
    }
  ];

  return (
    <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
          Closed-Loop Intervention Status
        </span>
        <span className="text-[10px] font-mono text-cyan-400 font-semibold">
          {recommendedIntervention === 'NONE' ? 'NOMINAL' : recommendedIntervention}
        </span>
      </div>

      <div className="space-y-2 my-2">
        {levels.map((lvl) => {
          const Icon = lvl.icon;
          return (
            <div
              key={lvl.id}
              className={`p-2.5 rounded-xl border transition-all flex items-center gap-3 ${
                lvl.active
                  ? lvl.color
                  : 'border-slate-800/80 bg-slate-950/40 text-slate-500 opacity-60'
              }`}
            >
              <div
                className={`p-2 rounded-lg ${
                  lvl.active ? 'bg-slate-900' : 'bg-slate-900/50'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold font-mono tracking-tight">{lvl.label}</div>
                <div className="text-[10px] text-slate-400 font-mono">{lvl.desc}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default InterventionPanel;
