import React, { useState, useEffect } from 'react';
import { 
  Truck, 
  Navigation, 
  ShieldAlert, 
  Activity, 
  Sparkles, 
  TrendingUp
} from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

import CognitiveHeadroomMeter from '../components/CognitiveHeadroomMeter';
import RiskGauge from '../components/RiskGauge';
import useSocketTelemetry from '../hooks/useSocketTelemetry';
import useSafetyState from '../hooks/useSafetyState';

export const Dashboard: React.FC = () => {
  const { telemetry } = useSocketTelemetry();
  const safetyState = useSafetyState('KA-01-EQ-9821');

  const [kpis, setKpis] = useState({
    totalVehicles: 2,
    activeVehicles: 2,
    activeMissions: 1,
    incidentsToday: 1,
    avgHealthScore: 97.5,
    preventedAccidentsEst: 14
  });

  const [trendData, setTrendData] = useState<any[]>([
    { time: '00:00', avgHeadroom: 0.88, fleetRiskPct: 14, incidents: 0 },
    { time: '03:00', avgHeadroom: 0.82, fleetRiskPct: 22, incidents: 1 },
    { time: '06:00', avgHeadroom: 0.85, fleetRiskPct: 18, incidents: 0 },
    { time: '09:00', avgHeadroom: 0.90, fleetRiskPct: 12, incidents: 0 },
    { time: '12:00', avgHeadroom: 0.86, fleetRiskPct: 15, incidents: 0 },
    { time: '15:00', avgHeadroom: 0.84, fleetRiskPct: 17, incidents: 0 },
    { time: '18:00', avgHeadroom: 0.79, fleetRiskPct: 26, incidents: 1 },
    { time: '21:00', avgHeadroom: 0.81, fleetRiskPct: 20, incidents: 0 }
  ]);

  useEffect(() => {
    const fetchKPIs = async () => {
      try {
        const resp = await axios.get('/api/analytics/kpis');
        if (resp.data) setKpis(resp.data);
      } catch {}
      try {
        const tResp = await axios.get('/api/analytics/trend');
        if (tResp.data && Array.isArray(tResp.data)) setTrendData(tResp.data);
      } catch {}
    };
    fetchKPIs();
  }, []);

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black font-display text-white tracking-tight flex items-center gap-3">
            Fleet Safety Executive Command
            <span className="px-2 py-0.5 text-xs font-mono font-bold bg-cyan-950/90 border border-cyan-500/40 text-cyan-300 rounded-lg">
              LIVE 10Hz TELEMETRY
            </span>
          </h1>
          <p className="text-xs md:text-sm text-slate-400 font-mono mt-1">
            Autonomous Risk Prevention • Cognitive Headroom & Closed-Loop Telematics
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/tracking"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono font-bold transition-all shadow-lg shadow-cyan-600/30 hover:scale-105"
          >
            <Navigation className="w-4 h-4" />
            Launch Live GIS Cockpit
          </Link>
          <Link
            to="/simulator"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono font-semibold transition-colors"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            Scenario Simulator
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden group hover:border-cyan-500/40 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase font-semibold">Fleet Inventory</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-950/60 border border-cyan-800/60 flex items-center justify-center text-cyan-400">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black font-display text-white">{kpis.totalVehicles}</span>
            <span className="text-xs font-mono text-emerald-400 font-bold">100% Active</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/60 flex justify-between text-[11px] font-mono text-slate-400">
            <span>Volvo FH16 + Tata Prima</span>
            <span className="text-cyan-400">Connected</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden group hover:border-emerald-500/40 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase font-semibold">Active Missions</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-950/60 border border-emerald-800/60 flex items-center justify-center text-emerald-400">
              <Navigation className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black font-display text-white">{kpis.activeMissions}</span>
            <span className="text-xs font-mono text-cyan-400">BLR → BOM NH-48</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/60 flex justify-between text-[11px] font-mono text-slate-400">
            <span>Live Speed: <span className="text-white font-bold">{telemetry.speed.toFixed(1)} km/h</span></span>
            <span className="text-emerald-400">In Transit</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden group hover:border-amber-500/40 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase font-semibold">Hazards Today</span>
            <div className="w-8 h-8 rounded-xl bg-amber-950/60 border border-amber-800/60 flex items-center justify-center text-amber-400">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black font-display text-white">{kpis.incidentsToday}</span>
            <span className="text-xs font-mono text-amber-400">Stage 2 Intercepted</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/60 flex justify-between text-[11px] font-mono text-slate-400">
            <span>Prevented Accidents:</span>
            <span className="text-emerald-400 font-bold">~{kpis.preventedAccidentsEst} YTD</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl relative overflow-hidden group hover:border-purple-500/40 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase font-semibold">Fleet Health Score</span>
            <div className="w-8 h-8 rounded-xl bg-purple-950/60 border border-purple-800/60 flex items-center justify-center text-purple-400">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black font-display text-white">{kpis.avgHealthScore}%</span>
            <span className="text-xs font-mono text-purple-400">Optimal Reliability</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/60 flex justify-between text-[11px] font-mono text-slate-400">
            <span>Telematics Health:</span>
            <span className="text-emerald-400 font-bold">99.2% Nominal</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <CognitiveHeadroomMeter
          headroomIndex={safetyState.cognitiveHeadroom.cognitiveHeadroomIndex}
          headroomLevel={safetyState.cognitiveHeadroom.headroomLevel}
          isSuppressed={safetyState.cognitiveHeadroom.isSuppressed}
          suppressionReason={safetyState.cognitiveHeadroom.suppressionReason}
          ear={0.31}
          mar={0.14}
          steerRate={1.5}
          latAccel={0.04}
          macroMfi={safetyState.cognitiveHeadroom.macroMfi}
          macroState={safetyState.cognitiveHeadroom.macroState}
          forecastTargetThreshold={safetyState.cognitiveHeadroom.forecastTargetThreshold}
          macroAdvisoryEmitted={safetyState.cognitiveHeadroom.macroAdvisoryEmitted}
        />

        <RiskGauge
          riskScorePct={safetyState.mlRisk.riskScorePct}
          riskLevel={safetyState.mlRisk.riskLevel}
          recommendedAction={safetyState.mlRisk.recommendedAction}
          featureContributions={safetyState.mlRisk.featureContributions}
        />
      </div>

      <div className="p-4 md:p-6 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold font-display text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              24-Hour Fleet Safety & Cognitive Headroom Trends
            </h2>
            <p className="text-xs font-mono text-slate-400">
              Aggregated temporal index showing $CH_I$ vs. Fleet Risk Probability
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-cyan-500" />
              <span className="text-slate-300">Avg Headroom ($CH_I$)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-purple-500" />
              <span className="text-slate-300">Fleet Risk %</span>
            </div>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData}>
              <defs>
                <linearGradient id="headroomGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="riskGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#a855f7" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="time" stroke="#64748b" textAnchor="end" fontSize={11} fontStyle="monospace" />
              <YAxis stroke="#64748b" fontSize={11} fontStyle="monospace" />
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
              <Area type="monotone" dataKey="avgHeadroom" stroke="#06b6d4" strokeWidth={3} fillOpacity={1} fill="url(#headroomGrad)" name="Headroom Index" />
              <Area type="monotone" dataKey="fleetRiskPct" stroke="#a855f7" strokeWidth={2} fillOpacity={1} fill="url(#riskGrad)" name="Risk %" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
