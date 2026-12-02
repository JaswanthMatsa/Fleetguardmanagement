import React, { useState, useEffect } from 'react';
import { History, ShieldAlert, CheckCircle2, Clock, AlertTriangle, Play, RefreshCw } from 'lucide-react';
import type { SafetyStateData } from '../hooks/useSafetyState';

export interface ForecastTimelineEvent {
  id: string;
  timestamp: string;
  timeFormatted: string;
  eventType: 'DECLINE_DETECTED' | 'PREDICTION_COMPUTED' | 'TIER_SELECTED' | 'WORKLOAD_DELAY' | 'MANEUVER_COMPLETE' | 'INTERVENTION_ISSUED' | 'DRIVER_RECOVERED' | 'NOMINAL';
  title: string;
  description: string;
  tier?: string;
  chI?: number;
  predictedSeconds?: number | null;
  confidence?: number;
}

interface ForecastDecisionTimelineProps {
  safetyState?: SafetyStateData;
  vehicleId?: string;
}

export const ForecastDecisionTimeline: React.FC<ForecastDecisionTimelineProps> = ({
  safetyState
}) => {
  const [events, setEvents] = useState<ForecastTimelineEvent[]>([
    {
      id: 'init-1',
      timestamp: new Date(Date.now() - 60000).toISOString(),
      timeFormatted: new Date(Date.now() - 60000).toLocaleTimeString(),
      eventType: 'NOMINAL',
      title: 'Baseline Monitoring Active',
      description: 'CH_I=0.825 • Optimal cognitive availability • Continuous 10Hz telemetry'
    }
  ]);

  // Keep track of previous state to detect real-time decision transitions
  const [prevState, setPrevState] = useState<{
    forecastActive?: boolean;
    predictedSeconds?: number | null;
    tier?: string;
    isDelayed?: boolean;
    isRecovered?: boolean;
    chI?: number;
  }>({});

  useEffect(() => {
    if (!safetyState) return;

    const ch = safetyState.cognitiveHeadroom;
    const rec = safetyState.recoveryState;
    const now = new Date();
    const timeFormatted = now.toLocaleTimeString();

    const newEvents: ForecastTimelineEvent[] = [];

    // 1. Detect start of declining forecast
    if (ch.forecast_active && !prevState.forecastActive) {
      newEvents.push({
        id: `ev-decline-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'DECLINE_DETECTED',
        title: 'CH_I Trend Decline Detected',
        description: `Linear slope ${ch.forecast_slope ? ch.forecast_slope.toFixed(4) : '-0.0050'}/s • Confidence: ${((ch.forecast_confidence || 0) * 100).toFixed(0)}%`,
        chI: ch.cognitiveHeadroomIndex,
        confidence: ch.forecast_confidence
      });
    }

    // 2. Detect updated time-to-critical prediction
    if (
      ch.forecast_active &&
      ch.predicted_seconds_to_critical !== null &&
      ch.predicted_seconds_to_critical !== undefined &&
      ch.predicted_seconds_to_critical !== prevState.predictedSeconds
    ) {
      newEvents.push({
        id: `ev-pred-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'PREDICTION_COMPUTED',
        title: `${ch.predicted_seconds_to_critical}s Predicted to Critical`,
        description: `CH_I (${ch.cognitiveHeadroomIndex.toFixed(3)}) trending toward 0.30 critical threshold`,
        predictedSeconds: ch.predicted_seconds_to_critical,
        confidence: ch.forecast_confidence
      });
    }

    // 3. Detect Proactive Tier Selection
    if (ch.forecast_tier && ch.forecast_tier !== 'NONE' && ch.forecast_tier !== prevState.tier) {
      newEvents.push({
        id: `ev-tier-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'TIER_SELECTED',
        title: `${ch.forecast_tier.replace('_', ' ')} Selected`,
        description: `Proactive severity scaling applied based on ${ch.predicted_seconds_to_critical || 0}s horizon`,
        tier: ch.forecast_tier
      });
    }

    // 4. Detect Workload Gate Delay Trigger
    if (ch.forecast_delayed && !prevState.isDelayed) {
      newEvents.push({
        id: `ev-delay-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'WORKLOAD_DELAY',
        title: 'Intervention Delayed — High Steering Workload',
        description: ch.delay_reason || 'Proactive alert delayed to prevent driver startle hazard during cornering/swerving'
      });
    }

    // 5. Detect Maneuver Complete / Delay Lifted
    if (!ch.forecast_delayed && prevState.isDelayed) {
      newEvents.push({
        id: `ev-maneuver-end-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'MANEUVER_COMPLETE',
        title: 'Maneuver Complete — Delay Lifted',
        description: `Kinematics normalized • Reevaluated intervention tier: ${ch.recommendedIntervention}`
      });
    }

    // 6. Detect Reactive / Proactive Intervention Dispatched
    if (ch.recommendedIntervention !== 'NONE' && (!prevState.tier || prevState.tier === 'NONE')) {
      newEvents.push({
        id: `ev-interv-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'INTERVENTION_ISSUED',
        title: `${ch.recommendedIntervention.replace(/_/g, ' ')} Issued`,
        description: 'Closed-loop safety signal dispatched to vehicle actuators & operator HUD'
      });
    }

    // 7. Detect Driver Recovery & Buffer Reset
    if (rec.isRecovered && !prevState.isRecovered && prevState.isRecovered !== undefined) {
      newEvents.push({
        id: `ev-rec-${now.getTime()}`,
        timestamp: now.toISOString(),
        timeFormatted,
        eventType: 'DRIVER_RECOVERED',
        title: 'Driver Attention Recovered — Forecast Reset',
        description: `Sustained attentive EAR observed (${rec.observedAttentiveSec.toFixed(1)}s >= ${rec.requiredRecoveryWindowSec.toFixed(1)}s) • Historical buffer reset`
      });
    }

    if (newEvents.length > 0) {
      setEvents((prev) => [...newEvents, ...prev].slice(0, 20)); // Keep latest 20 events
    }

    setPrevState({
      forecastActive: ch.forecast_active,
      predictedSeconds: ch.predicted_seconds_to_critical,
      tier: ch.forecast_tier,
      isDelayed: ch.forecast_delayed,
      isRecovered: rec.isRecovered,
      chI: ch.cognitiveHeadroomIndex
    });
  }, [safetyState]);

  const getEventBadge = (type: ForecastTimelineEvent['eventType']) => {
    switch (type) {
      case 'DECLINE_DETECTED':
        return {
          icon: <Clock className="w-3.5 h-3.5 text-amber-400" />,
          color: 'border-amber-500/40 bg-amber-950/40 text-amber-300'
        };
      case 'PREDICTION_COMPUTED':
        return {
          icon: <Clock className="w-3.5 h-3.5 text-cyan-400" />,
          color: 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
        };
      case 'TIER_SELECTED':
        return {
          icon: <Play className="w-3.5 h-3.5 text-purple-400" />,
          color: 'border-purple-500/40 bg-purple-950/40 text-purple-300'
        };
      case 'WORKLOAD_DELAY':
        return {
          icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />,
          color: 'border-rose-500/40 bg-rose-950/40 text-rose-300'
        };
      case 'MANEUVER_COMPLETE':
        return {
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
          color: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
        };
      case 'INTERVENTION_ISSUED':
        return {
          icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />,
          color: 'border-rose-500/60 bg-rose-950/60 text-rose-200'
        };
      case 'DRIVER_RECOVERED':
        return {
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />,
          color: 'border-teal-500/40 bg-teal-950/40 text-teal-300'
        };
      default:
        return {
          icon: <History className="w-3.5 h-3.5 text-slate-400" />,
          color: 'border-slate-800 bg-slate-900 text-slate-400'
        };
    }
  };

  return (
    <div className="p-4 md:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-cyan-400" />
          <h3 className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
            Predictive Decision & Safety State Timeline
          </h3>
        </div>
        <button
          onClick={() =>
            setEvents([
              {
                id: `reset-${Date.now()}`,
                timestamp: new Date().toISOString(),
                timeFormatted: new Date().toLocaleTimeString(),
                eventType: 'NOMINAL',
                title: 'Timeline Log Reset',
                description: 'Listening for real-time forecast and gating state transitions...'
              }
            ])
          }
          className="p-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          title="Reset Timeline Log"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto pr-1 select-text scrollbar-thin scrollbar-thumb-slate-700">
        {events.map((ev) => {
          const badge = getEventBadge(ev.eventType);
          return (
            <div
              key={ev.id}
              className={`p-2.5 rounded-xl border flex items-start gap-2.5 text-xs font-mono transition-all ${badge.color}`}
            >
              <div className="flex-shrink-0 mt-0.5">{badge.icon}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-[11px] text-white truncate">{ev.title}</span>
                  <span className="text-[10px] text-slate-400 opacity-80 flex-shrink-0">{ev.timeFormatted}</span>
                </div>
                <div className="text-[10px] text-slate-300/80 leading-relaxed mt-0.5 break-words">
                  {ev.description}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ForecastDecisionTimeline;
