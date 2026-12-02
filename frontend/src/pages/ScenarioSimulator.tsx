import React, { useState } from 'react';
import { Sliders, Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import axios from 'axios';

import CognitiveHeadroomMeter from '../components/CognitiveHeadroomMeter';
import RiskGauge from '../components/RiskGauge';
import RecoveryIndicator from '../components/RecoveryIndicator';

interface SimulationParams {
  name?: string;
  speed: number;
  ear: number;
  mar: number;
  steerRate: number;
  latAccel: number;
  sessionHours: number;
}

export const ScenarioSimulator: React.FC = () => {
  const [speed, setSpeed] = useState<number>(85.0);
  const [ear, setEar] = useState<number>(0.28);
  const [mar, setMar] = useState<number>(0.15);
  const [steerRate, setSteerRate] = useState<number>(2.5);
  const [latAccel, setLatAccel] = useState<number>(0.05);
  const [sessionHours, setSessionHours] = useState<number>(3.5);
  const [activePreset, setActivePreset] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [simResult, setSimResult] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRunMeta, setLastRunMeta] = useState<{ time: string; latencyMs: number; simId: string } | null>(null);

  const handleRunSimulation = async (override?: SimulationParams) => {
    const payload = override || {
      name: activePreset || 'Custom What-If Scenario',
      speed,
      ear,
      mar,
      steerRate,
      latAccel,
      sessionHours
    };
    setLoading(true);
    setErrorMsg(null);
    const startMs = performance.now();
    try {
      const resp = await axios.post('/api/simulation/run', payload);
      const elapsed = Math.round(performance.now() - startMs);
      setSimResult(resp.data);
      setLastRunMeta({
        time: new Date().toLocaleTimeString(),
        latencyMs: elapsed,
        simId: String(resp.data.simulationId || '').slice(0, 8)
      });
    } catch (e: any) {
      console.error('Simulation error:', e);
      setErrorMsg(e?.response?.data?.error || e?.message || 'Failed to execute simulation');
    } finally {
      setLoading(false);
    }
  };

  const applyPreset = (preset: 'microsleep' | 'swerve' | 'latenight') => {
    let params: SimulationParams;
    if (preset === 'microsleep') {
      params = { name: 'Highway Micro-Sleep', speed: 95.0, ear: 0.12, mar: 0.15, steerRate: 1.0, latAccel: 0.03, sessionHours: 4.5 };
    } else if (preset === 'swerve') {
      params = { name: 'Swerve / Startle Suppression', speed: 80.0, ear: 0.18, mar: 0.20, steerRate: 35.0, latAccel: 0.45, sessionHours: 6.0 };
    } else {
      params = { name: 'Late Night Haul', speed: 72.0, ear: 0.16, mar: 0.65, steerRate: 8.0, latAccel: 0.12, sessionHours: 8.5 };
    }

    setActivePreset(preset);
    setSpeed(params.speed);
    setEar(params.ear);
    setMar(params.mar);
    setSteerRate(params.steerRate);
    setLatAccel(params.latAccel);
    setSessionHours(params.sessionHours);
    handleRunSimulation(params);
  };

  React.useEffect(() => {
    handleRunSimulation();
  }, []);

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
            <Sliders className="w-6 h-6 text-cyan-400" />
            Cognitive & Kinematic Scenario Simulator
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Test CH<sub>I</sub> Headroom Modulation, Dynamic Recovery Windows (T<sub>rec</sub>), and ML Predictive Risk
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => { applyPreset('microsleep'); }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
              activePreset === 'microsleep'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-300'
            }`}
          >
            Preset 1: Highway Micro-Sleep
          </button>
          <button
            onClick={() => { applyPreset('swerve'); }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
              activePreset === 'swerve'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-300'
            }`}
          >
            Preset 2: Swerve / Startle Suppression
          </button>
          <button
            onClick={() => { applyPreset('latenight'); }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
              activePreset === 'latenight'
                ? 'bg-purple-500/20 border-purple-400 text-purple-200 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-purple-300'
            }`}
          >
            Preset 3: Late Night Haul
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-mono flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {lastRunMeta && !errorMsg && (
        <div className="px-3 py-2 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Executed: <strong className="text-white">{simResult?.name || 'Custom What-If Scenario'}</strong>
            <span className="text-slate-400">• ID: {lastRunMeta.simId}</span>
            <span className="text-slate-400">• Engine: {simResult?.mlSource === 'fastapi_ml' ? 'FastAPI ML (5001)' : 'Heuristic Engine'}</span>
          </span>
          <span className="text-slate-400">
            Updated at {lastRunMeta.time} ({lastRunMeta.latencyMs} ms)
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-4 md:p-6 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
              Simulation Parameters
            </span>
            <button
              onClick={() => handleRunSimulation()}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-mono font-bold transition-all shadow-md shadow-cyan-600/30 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? 'Simulating...' : 'Execute Simulation'}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Vehicle Speed</span>
              <span className="text-cyan-400 font-bold">{speed} km/h</span>
            </div>
            <input
              type="range"
              min="0"
              max="120"
              step="1"
              value={speed}
              onChange={(e) => { setActivePreset(null); setSpeed(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Eye Aspect Ratio (EAR)</span>
              <span className={`font-bold ${ear < 0.22 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {ear.toFixed(2)} {ear < 0.22 ? '(Eyes Closed)' : '(Attentive)'}
              </span>
            </div>
            <input
              type="range"
              min="0.05"
              max="0.40"
              step="0.01"
              value={ear}
              onChange={(e) => { setActivePreset(null); setEar(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Mouth Aspect Ratio (MAR)</span>
              <span className="text-amber-400 font-bold">{mar.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.10"
              max="0.80"
              step="0.02"
              value={mar}
              onChange={(e) => { setActivePreset(null); setMar(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Steering Velocity (|dθ/dt|)</span>
              <span className="text-purple-400 font-bold">{steerRate.toFixed(1)} °/s</span>
            </div>
            <input
              type="range"
              min="0"
              max="50"
              step="0.5"
              value={steerRate}
              onChange={(e) => { setActivePreset(null); setSteerRate(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-purple-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Lateral Acceleration (|a_lat|)</span>
              <span className="text-emerald-400 font-bold">{latAccel.toFixed(2)} g</span>
            </div>
            <input
              type="range"
              min="0.0"
              max="0.60"
              step="0.01"
              value={latAccel}
              onChange={(e) => { setActivePreset(null); setLatAccel(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300">Driving Shift Duration</span>
              <span className="text-white font-bold">{sessionHours.toFixed(1)} Hours</span>
            </div>
            <input
              type="range"
              min="0.5"
              max="12.0"
              step="0.5"
              value={sessionHours}
              onChange={(e) => { setActivePreset(null); setSessionHours(parseFloat(e.target.value)); }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {simResult ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <CognitiveHeadroomMeter
                headroomIndex={simResult.cognitiveHeadroom.cognitiveHeadroomIndex}
                headroomLevel={simResult.cognitiveHeadroom.headroomLevel}
                isSuppressed={simResult.cognitiveHeadroom.isSuppressed}
                suppressionReason={simResult.cognitiveHeadroom.suppressionReason}
                ear={simResult.inputs?.ear ?? ear}
                mar={simResult.inputs?.mar ?? mar}
                steerRate={simResult.inputs?.steerRate ?? steerRate}
                latAccel={simResult.inputs?.latAccel ?? latAccel}
                predictedSecondsToCritical={simResult.cognitiveHeadroom.predicted_seconds_to_critical}
                forecastConfidence={simResult.cognitiveHeadroom.forecast_confidence}
                forecastSlope={simResult.cognitiveHeadroom.forecast_slope}
                forecastActive={simResult.cognitiveHeadroom.forecast_active}
                forecastTier={simResult.cognitiveHeadroom.forecast_tier}
                forecastDelayed={simResult.cognitiveHeadroom.forecast_delayed}
                delayReason={simResult.cognitiveHeadroom.delay_reason}
                recentHistory={simResult.cognitiveHeadroom.recent_ch_i_history}
                macroMfi={simResult.cognitiveHeadroom.macroMfi}
                macroState={simResult.cognitiveHeadroom.macroState}
                forecastTargetThreshold={simResult.cognitiveHeadroom.forecastTargetThreshold}
                macroAdvisoryEmitted={simResult.cognitiveHeadroom.macroAdvisoryEmitted}
              />

              <RiskGauge
                riskScorePct={simResult.riskScore}
                riskLevel={simResult.riskLevel}
                recommendedAction={
                  simResult.recommendedAction ||
                  (simResult.riskLevel === 'CRITICAL'
                    ? 'Emergency Siren & Rest Lock'
                    : simResult.riskLevel === 'HIGH'
                    ? 'Warning Alert & Ops Notification'
                    : 'Nominal Driving Parameters')
                }
                featureContributions={simResult.featureContributions}
              />

              <div className="md:col-span-2">
                <RecoveryIndicator
                  requiredRecoveryWindowSec={simResult.recoveryWindowSec}
                  observedAttentiveSec={0.0}
                  isRecovered={simResult.cognitiveHeadroom.rawStage === 0}
                  activeStage={simResult.cognitiveHeadroom.rawStage}
                />
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center p-12 text-slate-500 font-mono text-sm">
              Adjust parameters and click 'Execute Simulation'
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ScenarioSimulator;
