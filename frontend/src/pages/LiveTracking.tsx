import React, { useState, useEffect } from 'react';
import { 
  Navigation, 
  ShieldAlert,
  Play,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import axios from 'axios';

import MapTracker from '../components/MapTracker';
import TelemetryGauge from '../components/TelemetryGauge';
import AdasCameraFeed from '../components/AdasCameraFeed';
import CognitiveHeadroomMeter from '../components/CognitiveHeadroomMeter';
import RiskGauge from '../components/RiskGauge';
import InterventionPanel from '../components/InterventionPanel';
import RecoveryIndicator from '../components/RecoveryIndicator';
import ForecastDecisionTimeline from '../components/ForecastDecisionTimeline';
import SimulationControlPanel from '../components/SimulationControlPanel';

import useSocketTelemetry from '../hooks/useSocketTelemetry';
import useSafetyState from '../hooks/useSafetyState';

export const LiveTracking: React.FC = () => {
  const [activeVehicleId, setActiveVehicleId] = useState<string>('KA-01-EQ-9821');
  const [scenarioRunning, setScenarioRunning] = useState<string | null>(null);
  const { connected, telemetry, latestAlert } = useSocketTelemetry(activeVehicleId);
  const safetyState = useSafetyState(activeVehicleId);
  const [activeTrip, setActiveTrip] = useState<{
    routeCoordinates?: [number, number][];
    originName?: string;
    destinationName?: string;
  } | null>(null);

  useEffect(() => {
    const fetchActiveTrip = async () => {
      try {
        const resp = await axios.get('/api/trips/active');
        if (resp.data) {
          let coords: [number, number][] = [];
          if (resp.data.parsedGeometry && Array.isArray(resp.data.parsedGeometry) && resp.data.parsedGeometry.length > 0) {
            coords = resp.data.parsedGeometry;
          } else if (resp.data.routeGeometry) {
            try {
              coords = typeof resp.data.routeGeometry === 'string'
                ? JSON.parse(resp.data.routeGeometry)
                : resp.data.routeGeometry;
            } catch {}
          }
          setActiveTrip({
            routeCoordinates: coords.length > 0 ? coords : undefined,
            originName: resp.data.origin || resp.data.originName || 'Bengaluru Tech Logistics Hub (KA)',
            destinationName: resp.data.destination || resp.data.destinationName || 'Jawaharlal Nehru Port Trust, Mumbai (MH)'
          });
        }
      } catch {}
    };
    fetchActiveTrip();
  }, [activeVehicleId]);

  const triggerDemoScenario = async (scenario: 'SCENARIO_A' | 'SCENARIO_B' | 'SCENARIO_C' | 'NORMAL') => {
    try {
      setScenarioRunning(scenario);
      await axios.post('/api/simulation/trigger-scenario', {
        scenario,
        vehicleId: activeVehicleId
      });
      setTimeout(() => {
        if (scenario === 'NORMAL') setScenarioRunning(null);
      }, 1500);
    } catch (err) {
      console.warn('Trigger demo scenario error:', err);
    }
  };

  const handleTripStarted = (tripInfo: { originName: string; destinationName: string; routeCoordinates?: [number, number][] }) => {
    setActiveTrip({
      originName: tripInfo.originName,
      destinationName: tripInfo.destinationName,
      routeCoordinates: tripInfo.routeCoordinates
    });
  };

  const isTripActive =
    !telemetry.isPaused &&
    telemetry.status !== 'PAUSED' &&
    telemetry.status !== 'COMPLETED' &&
    telemetry.status !== 'IDLE';

  return (
    <div className="p-3.5 sm:p-5 md:p-6 space-y-4 md:space-y-5 max-w-[1700px] mx-auto select-none">
      {/* 1. Page Header with Real-Time Stream Status & Demo Scenario Triggers */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-2 border-b border-slate-800/60">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex-shrink-0">
              <Navigation className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg sm:text-xl lg:text-2xl font-black font-display text-white tracking-tight whitespace-nowrap">
                  Live GIS Cockpit & Predictive Safety
                </h1>
                <span className={`px-2 py-0.5 text-[11px] font-mono font-bold rounded-lg border flex-shrink-0 ${
                  connected
                    ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-400 animate-pulse'
                    : 'bg-rose-950/90 border-rose-500/40 text-rose-400'
                }`}>
                  {connected ? '10Hz STREAM ACTIVE' : 'STREAM DISCONNECTED'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 font-mono mt-0.5">
                Real-Time Telematics • Predictive Time-to-Critical Forecasting • Workload-Gated Intervention
              </p>
            </div>
          </div>
        </div>

        {/* Demo Scenario Quick-Triggers (Section 14) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono">
            <span className="text-[10px] text-slate-400 px-2 font-bold flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-cyan-400" />
              DEMO PRESETS:
            </span>
            <button
              onClick={() => triggerDemoScenario('SCENARIO_A')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                scenarioRunning === 'SCENARIO_A'
                  ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30 animate-pulse'
                  : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700'
              }`}
              title="Scenario A: Gradual decline -> Tier 1 -> Tier 2 -> Tier 3 before critical"
            >
              <Play className="w-3 h-3 text-amber-400" />
              Scenario A (Escalation)
            </button>
            <button
              onClick={() => triggerDemoScenario('SCENARIO_B')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                scenarioRunning === 'SCENARIO_B'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30 animate-pulse'
                  : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700'
              }`}
              title="Scenario B: Declining state + High Steering Swerve -> Workload delay -> Execute on completion"
            >
              <Play className="w-3 h-3 text-rose-400" />
              Scenario B (Workload Gate)
            </button>
            <button
              onClick={() => triggerDemoScenario('SCENARIO_C')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                scenarioRunning === 'SCENARIO_C'
                  ? 'bg-teal-600 text-white shadow-md shadow-teal-600/30 animate-pulse'
                  : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700'
              }`}
              title="Scenario C: Driver attentive -> T_rec confirmed -> Forecast buffer reset"
            >
              <Play className="w-3 h-3 text-teal-400" />
              Scenario C (Recovery)
            </button>
            <button
              onClick={() => triggerDemoScenario('NORMAL')}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              title="Reset to Normal Telemetry"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Simulation Control Panel (Vehicle, Driver, Route, Speed & Playback) */}
      <SimulationControlPanel
        activeVehicleId={activeVehicleId}
        onSelectVehicle={(vehId) => setActiveVehicleId(vehId)}
        onTripStarted={handleTripStarted}
      />

      {/* 3. Reactive Alert Notification Banner */}
      {isTripActive && latestAlert && latestAlert.stage >= 2 && (
        <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-mono shadow-xl animate-bounce ${
          latestAlert.stage === 3
            ? 'bg-rose-950/90 border-rose-500 text-rose-200'
            : 'bg-amber-950/90 border-amber-500 text-amber-200'
        }`}>
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 flex-shrink-0 text-white" />
            <div>
              <span className="font-black text-sm uppercase">
                {latestAlert.severity} ALERT: {latestAlert.eventType}
              </span>
              <span className="ml-3 text-slate-300">
                Stage {latestAlert.stage} | EAR: {latestAlert.earValue?.toFixed(2) || '0.14'} | Time: {new Date(latestAlert.timestamp).toLocaleTimeString()}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded bg-black/60 text-white font-bold text-[10px] uppercase">
            {latestAlert.stage === 3 ? 'SIREN TRIGGERED' : 'BEEPER DISPATCHED'}
          </span>
        </div>
      )}

      {/* 4. Primary Telemetry Stream Gauges (Cruising Speed, RPM, Fuel, Thermal Core) */}
      <TelemetryGauge
        speed={telemetry.speed}
        rpm={telemetry.rpm}
        engineTemp={telemetry.engineTemp}
        fuelLevel={telemetry.fuelLevel}
        batteryVoltage={telemetry.batteryVoltage}
      />

      {/* 5. Map Tracker + Edge Video Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-h-[440px]">
        <div className="lg:col-span-7 h-full">
          <MapTracker
            latitude={telemetry.latitude}
            longitude={telemetry.longitude}
            speed={telemetry.speed}
            heading={telemetry.heading}
            plateNumber={telemetry.plateNumber || activeVehicleId}
            routeGeometry={activeTrip?.routeCoordinates}
            originName={activeTrip?.originName || 'Bengaluru Tech Logistics Hub (KA)'}
            destinationName={activeTrip?.destinationName || 'Jawaharlal Nehru Port Trust, Mumbai (MH)'}
            macroState={safetyState.cognitiveHeadroom.macroState}
            macroMfi={safetyState.cognitiveHeadroom.macroMfi}
          />
        </div>

        <div className="lg:col-span-5 h-full">
          <AdasCameraFeed
            currentStage={safetyState.cognitiveHeadroom.rawStage}
            earValue={0.31}
            faceDetected={true}
            tripActive={isTripActive}
          />
        </div>
      </div>

      {/* 6. Closed-Loop Safety, Cognitive Headroom & Timeline Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Cognitive Headroom Meter with Predictive Time-to-Critical */}
        <CognitiveHeadroomMeter
          headroomIndex={safetyState.cognitiveHeadroom.cognitiveHeadroomIndex}
          headroomLevel={safetyState.cognitiveHeadroom.headroomLevel}
          isSuppressed={safetyState.cognitiveHeadroom.isSuppressed}
          suppressionReason={safetyState.cognitiveHeadroom.suppressionReason}
          ear={Math.max(0.05, Math.min(0.45, 1 - (safetyState.cognitiveHeadroom.safetyVectorBreakdown?.ocularStrain ?? 0.276) / 0.4))}
          mar={Math.max(0.1, Math.min(0.8, (safetyState.cognitiveHeadroom.safetyVectorBreakdown?.oralStrain ?? 0.028) / 0.2))}
          steerRate={((safetyState.cognitiveHeadroom.safetyVectorBreakdown?.steeringStrain ?? 0.018) / 0.3) * 25}
          latAccel={((safetyState.cognitiveHeadroom.safetyVectorBreakdown?.lateralKinematicStrain ?? 0.011) / 0.1) * 0.35}
          predictedSecondsToCritical={safetyState.cognitiveHeadroom.predicted_seconds_to_critical}
          forecastConfidence={safetyState.cognitiveHeadroom.forecast_confidence}
          forecastSlope={safetyState.cognitiveHeadroom.forecast_slope}
          forecastActive={safetyState.cognitiveHeadroom.forecast_active}
          forecastTier={safetyState.cognitiveHeadroom.forecast_tier}
          forecastDelayed={safetyState.cognitiveHeadroom.forecast_delayed}
          delayReason={safetyState.cognitiveHeadroom.delay_reason}
          recentHistory={safetyState.cognitiveHeadroom.recent_ch_i_history}
          macroMfi={safetyState.cognitiveHeadroom.macroMfi}
          macroState={safetyState.cognitiveHeadroom.macroState}
          forecastTargetThreshold={safetyState.cognitiveHeadroom.forecastTargetThreshold}
          macroAdvisoryEmitted={safetyState.cognitiveHeadroom.macroAdvisoryEmitted}
        />

        <RecoveryIndicator
          requiredRecoveryWindowSec={safetyState.recoveryState.requiredRecoveryWindowSec}
          observedAttentiveSec={safetyState.recoveryState.observedAttentiveSec}
          isRecovered={safetyState.recoveryState.isRecovered}
          activeStage={safetyState.recoveryState.activeStage}
        />

        <RiskGauge
          riskScorePct={safetyState.mlRisk.riskScorePct}
          riskLevel={safetyState.mlRisk.riskLevel}
          recommendedAction={safetyState.mlRisk.recommendedAction}
          featureContributions={safetyState.mlRisk.featureContributions}
        />

        <InterventionPanel
          recommendedIntervention={safetyState.cognitiveHeadroom.recommendedIntervention}
          isSuppressed={safetyState.cognitiveHeadroom.isSuppressed}
        />
      </div>

      {/* 7. Forecast Decision Timeline Component */}
      <div className="w-full">
        <ForecastDecisionTimeline safetyState={safetyState} vehicleId={activeVehicleId} />
      </div>
    </div>
  );
};

export default LiveTracking;

