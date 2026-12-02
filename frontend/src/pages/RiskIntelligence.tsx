import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { BrainCircuit, Sparkles, Truck } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar
} from 'recharts';

import RiskGauge from '../components/RiskGauge';
import ForecastDecisionTimeline from '../components/ForecastDecisionTimeline';
import useSafetyState from '../hooks/useSafetyState';

export const RiskIntelligence: React.FC = () => {
  const [selectedVehicle, setSelectedVehicle] = useState<string>('KA-01-EQ-9821');
  const [vehicles, setVehicles] = useState<{ id: string; plateNumber: string; model: string }[]>([]);
  const safetyState = useSafetyState(selectedVehicle);

  useEffect(() => {
    axios
      .get('/api/vehicles')
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setVehicles(res.data);
        }
      })
      .catch(() => {});
  }, []);

  const breakdown = safetyState.cognitiveHeadroom.safetyVectorBreakdown || {
    ocularStrain: 0.08,
    oralStrain: 0.03,
    steeringStrain: 0.04,
    lateralKinematicStrain: 0.015
  };

  const factorBarData = (
    safetyState.mlRisk.featureContributions && safetyState.mlRisk.featureContributions.length > 0
      ? safetyState.mlRisk.featureContributions
      : [
          { factor: 'Driver Fatigue (EAR)', impact: 0.04, status: 'NORMAL' },
          { factor: 'Cruising Speed', impact: 0.18, status: 'NORMAL' },
          { factor: 'Kinematic Maneuver', impact: 0.03, status: 'NORMAL' }
        ]
  ).map((item) => ({
    name: item.factor,
    impact: Math.round(item.impact * 100),
    status: item.status
  }));

  const clampPct = (val: number) => Math.max(0, Math.min(100, Math.round(val)));
  const attentionScore = clampPct((1 - breakdown.ocularStrain / 0.4) * 100);
  const kinematicsScore = clampPct((1 - (breakdown.steeringStrain / 0.3 + breakdown.lateralKinematicStrain / 0.1) / 2) * 100);
  const headroomScore = clampPct(safetyState.cognitiveHeadroom.cognitiveHeadroomIndex * 100);
  const macroScore = clampPct((1 - (safetyState.cognitiveHeadroom.macroMfi ?? 0.08)) * 100);
  const recoveryScore = safetyState.recoveryState.isRecovered ? 96 : clampPct(40 + (safetyState.recoveryState.observedAttentiveSec / Math.max(1, safetyState.recoveryState.requiredRecoveryWindowSec)) * 50);
  const speedCompliance = clampPct(100 - safetyState.mlRisk.riskScorePct * 0.45);

  const radarData = [
    { subject: 'Attention / EAR', score: attentionScore, fullMark: 100 },
    { subject: 'Kinematics', score: kinematicsScore, fullMark: 100 },
    { subject: 'Speed Safety', score: speedCompliance, fullMark: 100 },
    { subject: 'Headroom (CH_I)', score: headroomScore, fullMark: 100 },
    { subject: 'Recovery Ready', score: recoveryScore, fullMark: 100 },
    { subject: 'Macro Rest', score: macroScore, fullMark: 100 }
  ];

  const competencyIndex = (
    radarData.reduce((acc, r) => acc + r.score, 0) / radarData.length
  ).toFixed(1);

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
            <BrainCircuit className="w-6 h-6 text-purple-400" />
            Predictive Risk Intelligence & ML Feature Attribution
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Live FastAPI Risk Inference • Real-Time Cognitive Headroom & Explainable Feature Attribution
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono">
          <Truck className="w-4 h-4 text-cyan-400" />
          <span className="text-slate-400">Unit:</span>
          <select
            value={selectedVehicle}
            onChange={(e) => setSelectedVehicle(e.target.value)}
            className="bg-transparent text-white font-bold outline-none cursor-pointer"
          >
            {vehicles.length > 0 ? (
              vehicles.map((v) => (
                <option key={v.id} value={v.plateNumber} className="bg-slate-900 text-white">
                  {v.plateNumber} ({v.model})
                </option>
              ))
            ) : (
              <>
                <option value="KA-01-EQ-9821" className="bg-slate-900">KA-01-EQ-9821</option>
                <option value="MH-12-PQ-4510" className="bg-slate-900">MH-12-PQ-4510</option>
              </>
            )}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 h-full">
          <RiskGauge
            riskScorePct={safetyState.mlRisk.riskScorePct}
            riskLevel={safetyState.mlRisk.riskLevel}
            recommendedAction={safetyState.mlRisk.recommendedAction}
            featureContributions={safetyState.mlRisk.featureContributions}
          />
        </div>

        <div className="lg:col-span-7 p-4 md:p-6 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
              6-Axis Pilot Competency & Risk Matrix
            </span>
            <span className="text-[10px] font-mono text-purple-400 font-semibold">
              INDEX: {competencyIndex} / 100
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#334155" />
                <PolarAngleAxis dataKey="subject" stroke="#94a3b8" fontSize={11} fontStyle="monospace" />
                <PolarRadiusAxis stroke="#475569" domain={[0, 100]} />
                <Radar name="Pilot Score" dataKey="score" stroke="#a855f7" fill="#a855f7" fillOpacity={0.35} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="p-4 md:p-6 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold font-display text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              Machine Learning Feature Importance & Risk Contribution Weights
            </h2>
            <p className="text-xs font-mono text-slate-400">
              Normalized impact scores derived from real-time biometric and telematic inputs
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={factorBarData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis type="number" stroke="#64748b" fontSize={11} domain={[0, 40]} unit="%" fontStyle="monospace" />
              <YAxis dataKey="name" type="category" stroke="#94a3b8" width={180} fontSize={11} fontStyle="monospace" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0a0f1d',
                  borderColor: '#334155',
                  borderRadius: '12px',
                  color: '#fff',
                  fontFamily: 'monospace',
                  fontSize: '12px'
                }}
              />
              <Bar dataKey="impact" fill="#a855f7" radius={[0, 8, 8, 0]} name="Risk Weight %" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Predictive Forecast & State Decision Timeline */}
      <div className="w-full">
        <ForecastDecisionTimeline safetyState={safetyState} vehicleId={selectedVehicle} />
      </div>
    </div>
  );
};

export default RiskIntelligence;
