import axios from 'axios';
import { PrismaClient } from '@prisma/client';
import { SafetyStateEngine, CognitiveStateResult } from './safety-state.engine';
import { RecoveryEngine, RecoverySessionState } from './recovery.engine';
import { SafetyMemoryService } from './safety-memory.service';
import { ForecastEngine } from './forecast.engine';
import { WorkloadGateService } from './workload-gate.service';
import { CoDriverService, CoDriverState } from './codriver.service';
import { BlinkFeed, BlinkService, BlinkState } from './blink.service';
import { BandService, BandState } from './band.service';
import { MacroFatigueService } from './macro-fatigue.service';
import { FORECAST_INTERVENTION_POLICY } from '../config/forecast.policy';
import { MACRO_FATIGUE_POLICY } from '../config/macro-fatigue.policy';
import { getIO } from '../socket/telemetry.socket';

const prisma = new PrismaClient();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

export interface FullSafetyAssessment {
  vehicleId: string;
  driverId?: string;
  cognitiveHeadroom: CognitiveStateResult;
  recoveryState: RecoverySessionState;
  band: BandState | null;
  coDriver: CoDriverState | null;
  blinks: BlinkState | null;
  mlRisk: {
    riskProbability: number;
    riskScorePct: number;
    riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    recommendedAction: string;
    featureContributions: { factor: string; impact: number; status: string }[];
  };
  timestamp: string;
}

export class InterventionEngine {
  /**
   * Evaluates complete closed-loop safety intervention pipeline:
   * Path A: Existing reactive safety threshold & startle-prevention modulation (infallible fallback)
   * Path B: Predictive time-to-critical forecasting + Workload-Gated severity-scaled intervention
   */
  public static async processSafetyCycle(
    vehicleId: string,
    driverId: string | undefined,
    ear: number,
    mar: number,
    steerRate: number,
    latAccel: number,
    rawStage: number,
    speed: number,
    tripId?: string,
    timestampMs: number = Date.now(),
    macroCouplingEnabled = true,
    faceValid = true,
    camera?: { pitch?: number; blinks?: BlinkFeed }
  ): Promise<FullSafetyAssessment> {
    // 1. Fetch driver memory (session hours, cumulative strain)
    const memory = await SafetyMemoryService.getDriverMemory(driverId);
    const sessionHours = SafetyMemoryService.getSessionHours(driverId);

    // 1. STAGE 1 (MACRO FATIGUE): Ingest frame & evaluate dynamic thresholds
    MacroFatigueService.ingestTelemetryFrame({
      vehicleId,
      ear,
      mar,
      pitch: camera?.pitch,
      faceValid,
      speed
    }, timestampMs);

    const macroAnalysis = MacroFatigueService.getMacroAnalysis(vehicleId, timestampMs);
    const macroThresholds = MacroFatigueService.getDynamicStage2Thresholds(vehicleId);
    // When macroCouplingEnabled is false (Stage 1 OFF), forecast target is held at nominal 0.30
    const activeTargetThreshold = macroCouplingEnabled ? macroThresholds.forecastTargetThreshold : 0.30;

    // 2. PATH A (REACTIVE SAFETY): Evaluate Cognitive Headroom Index (CH_I)
    const cognitiveHeadroom = SafetyStateEngine.evaluateHeadroom({
      ear,
      mar,
      steerRate,
      latAccel,
      rawStage,
      speed
    });

    // 3. PATH B (PREDICTIVE FORECASTING): Fit linear regression & calculate time-to-critical
    // Uses dynamic forecast target threshold (0.30 default; shifts to 0.40 when Stage 1 Advisory is ON and coupled)
    const forecastResult = ForecastEngine.updateAndForecast(
      vehicleId,
      cognitiveHeadroom.cognitiveHeadroomIndex,
      timestampMs,
      activeTargetThreshold
    );

    // Attach forecast and macro metadata to safety state
    cognitiveHeadroom.predicted_seconds_to_critical = forecastResult.predictedSecondsToCritical;
    cognitiveHeadroom.forecast_confidence = forecastResult.forecastConfidence;
    cognitiveHeadroom.forecast_slope = forecastResult.forecastSlope;
    cognitiveHeadroom.forecast_active = forecastResult.forecastActive;
    cognitiveHeadroom.forecast_tier = forecastResult.selectedTier;
    cognitiveHeadroom.recent_ch_i_history = forecastResult.recentHistory;
    cognitiveHeadroom.macroMfi = macroAnalysis.mfi;
    cognitiveHeadroom.macroState = macroAnalysis.macroState;
    cognitiveHeadroom.forecastTargetThreshold = activeTargetThreshold;
    cognitiveHeadroom.macroAdvisoryEmitted = macroAnalysis.macroAdvisoryEmitted;

    // 4. WORKLOAD GATE: Check if vehicle is currently in a high-workload maneuver
    const workloadGate = WorkloadGateService.evaluateGate(
      vehicleId,
      driverId,
      tripId,
      forecastResult.selectedTier,
      cognitiveHeadroom.cognitiveHeadroomIndex,
      forecastResult.predictedSecondsToCritical,
      forecastResult.forecastConfidence,
      steerRate,
      latAccel,
      timestampMs
    );

    cognitiveHeadroom.forecast_delayed = workloadGate.interventionDelayed;
    cognitiveHeadroom.delay_reason = workloadGate.delayReason;

    // 5. SEVERITY-SCALED INTERVENTION ARBITRATION
    // Reactive Path (Path A) is NEVER delayed or blocked by the workload gate.
    // Predictive Path (Path B) triggers proactive escalation if reactive has not already triggered.
    if (workloadGate.effectiveTier !== 'NONE') {
      if (
        workloadGate.effectiveTier === 'TIER_3_ACOUSTIC_EMERGENCY' &&
        cognitiveHeadroom.recommendedIntervention !== 'LEVEL_3_ACOUSTIC_EMERGENCY'
      ) {
        cognitiveHeadroom.recommendedIntervention = 'LEVEL_3_ACOUSTIC_EMERGENCY';
        cognitiveHeadroom.modulatedStage = Math.max(cognitiveHeadroom.modulatedStage, 3);
      } else if (
        workloadGate.effectiveTier === 'TIER_2_HAPTIC' &&
        cognitiveHeadroom.recommendedIntervention === 'NONE'
      ) {
        cognitiveHeadroom.recommendedIntervention = 'LEVEL_2_HAPTIC';
        cognitiveHeadroom.modulatedStage = Math.max(cognitiveHeadroom.modulatedStage, 2);
      } else if (
        workloadGate.effectiveTier === 'TIER_1_VISUAL' &&
        cognitiveHeadroom.recommendedIntervention === 'NONE'
      ) {
        cognitiveHeadroom.recommendedIntervention = 'LEVEL_1_VISUAL';
        cognitiveHeadroom.modulatedStage = Math.max(cognitiveHeadroom.modulatedStage, 1);
        cognitiveHeadroom.tier1Text = MACRO_FATIGUE_POLICY.tier1Text;
      }
    } else if (
      macroAnalysis.advisoryActive &&
      macroAnalysis.macroAdvisoryEmitted &&
      cognitiveHeadroom.recommendedIntervention === 'NONE'
    ) {
      // Stage 1 Macro Fatigue Advisory newly emitted -> Tier 1 Visual Advisory & Voice Note
      forecastResult.selectedTier = 'TIER_1_VISUAL';
      forecastResult.forecastActive = true;
      cognitiveHeadroom.forecast_tier = 'TIER_1_VISUAL';
      cognitiveHeadroom.forecast_active = true;
      cognitiveHeadroom.recommendedIntervention = 'LEVEL_1_VISUAL';
      cognitiveHeadroom.modulatedStage = Math.max(cognitiveHeadroom.modulatedStage, 1);
      cognitiveHeadroom.tier1Text = MACRO_FATIGUE_POLICY.tier1Text;
      cognitiveHeadroom.voiceNote = MACRO_FATIGUE_POLICY.voiceNote;
    }

    // Slower blinks than this driver's own usual: a gentle early warning, and nothing stronger.
    const blinks = BlinkService.update(driverId, camera?.blinks, timestampMs);
    if (blinks?.state === 'slow' && cognitiveHeadroom.recommendedIntervention === 'NONE' && !cognitiveHeadroom.isSuppressed && !cognitiveHeadroom.forecast_delayed) {
      cognitiveHeadroom.recommendedIntervention = 'LEVEL_1_VISUAL';
      cognitiveHeadroom.modulatedStage = Math.max(cognitiveHeadroom.modulatedStage, 1);
    }

    // The wrist band can strengthen a warning, never start one.
    const band = BandService.apply(vehicleId, cognitiveHeadroom, timestampMs);

    // Logs keep the engine's own decision, so answering a question never changes the measured warning results.
    const engineAction = cognitiveHeadroom.recommendedIntervention;
    const coDriver = CoDriverService.apply(vehicleId, cognitiveHeadroom, rawStage, timestampMs);

    // 3. Evaluate Dynamic Recovery Window (T_rec) & Anti-Flapping
    const recoveryState = RecoveryEngine.updateRecoveryState(
      vehicleId,
      driverId,
      ear,
      rawStage,
      sessionHours,
      memory.cumulativeStrainCount,
      timestampMs
    );

    // 4. Compute ML Risk Score (with fast fallback)
    let mlRisk = {
      riskProbability: 0.12,
      riskScorePct: 12.0,
      riskLevel: 'LOW' as 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL',
      recommendedAction: 'Nominal Driving Parameters • Safe Fleet Operation',
      featureContributions: [
        { factor: 'Driver Fatigue (EAR)', impact: 0.02, status: 'NORMAL' },
        { factor: 'Cruising Speed', impact: 0.10, status: 'NORMAL' }
      ]
    };

    try {
      const mlResp = await axios.post(
        `${ML_SERVICE_URL}/predict`,
        {
          speed,
          ear,
          mar,
          steer_rate: steerRate,
          lat_accel: latAccel,
          session_hours: sessionHours,
          engine_temp: 90.0,
          hour_of_day: new Date().getHours(),
          cumulative_strain: memory.cumulativeStrainCount
        },
        { timeout: 800 }
      );

      if (mlResp.data && mlResp.data.risk_probability !== undefined) {
        mlRisk = {
          riskProbability: mlResp.data.risk_probability,
          riskScorePct: mlResp.data.risk_score_pct,
          riskLevel: mlResp.data.risk_level,
          recommendedAction: mlResp.data.recommended_action,
          featureContributions: mlResp.data.feature_contributions || []
        };
      }
    } catch {
      // Heuristic ML calculation when ML service is starting up
      const fatigueFactor = Math.max(0, (0.24 - ear) * 3.0);
      const speedFactor = (speed / 100) * 0.2;
      const maneuverFactor = (steerRate / 30) * 0.15 + (latAccel / 0.4) * 0.1;
      const proba = Math.min(0.95, Math.max(0.05, 0.35 * fatigueFactor + 0.25 * speedFactor + 0.2 * maneuverFactor));

      let level: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'LOW';
      if (proba >= 0.7) level = 'CRITICAL';
      else if (proba >= 0.45) level = 'HIGH';
      else if (proba >= 0.25) level = 'MODERATE';

      mlRisk = {
        riskProbability: Math.round(proba * 100) / 100,
        riskScorePct: Math.round(proba * 1000) / 10,
        riskLevel: level,
        recommendedAction:
          level === 'CRITICAL'
            ? 'Level 3 Siren & Automated Rest Stop Guidance'
            : level === 'HIGH'
            ? 'Level 2 Warning Alert & Operations Notification'
            : 'Nominal Driving Parameters',
        featureContributions: [
          { factor: 'Driver Fatigue (EAR)', impact: Math.round(fatigueFactor * 100) / 100, status: fatigueFactor > 0.15 ? 'ELEVATED' : 'NORMAL' },
          { factor: 'Highway Cruising Speed', impact: Math.round(speedFactor * 100) / 100, status: speed > 85 ? 'ELEVATED' : 'NORMAL' },
          { factor: 'Kinematic Maneuver Strain', impact: Math.round(maneuverFactor * 100) / 100, status: maneuverFactor > 0.1 ? 'ELEVATED' : 'NORMAL' }
        ]
      };
    }

    const assessment: FullSafetyAssessment = {
      vehicleId,
      driverId,
      cognitiveHeadroom,
      recoveryState,
      band,
      coDriver,
      blinks,
      mlRisk,
      timestamp: new Date().toISOString()
    };

    // Asynchronously log significant forecast decisions to ForecastLog table
    if (
      forecastResult.forecastActive ||
      workloadGate.interventionDelayed ||
      cognitiveHeadroom.predicted_seconds_to_critical !== null
    ) {
      try {
        await prisma.forecastLog.create({
          data: {
            vehicleId,
            driverId: driverId || null,
            tripId: tripId || null,
            timestamp: new Date(timestampMs),
            createdAt: new Date(timestampMs),
            chI: cognitiveHeadroom.cognitiveHeadroomIndex,
            criticalThreshold: FORECAST_INTERVENTION_POLICY.criticalThreshold,
            slope: forecastResult.forecastSlope,
            predictedSecondsToCritical: forecastResult.predictedSecondsToCritical,
            forecastConfidence: forecastResult.forecastConfidence,
            forecastActive: forecastResult.forecastActive,
            selectedTier: forecastResult.selectedTier,
            interventionAction: engineAction,
            workloadState: workloadGate.workloadState,
            interventionDelayed: workloadGate.interventionDelayed,
            delayReason: workloadGate.delayReason || null,
            delayDurationMs: workloadGate.delayDurationMs ? Math.round(workloadGate.delayDurationMs) : null,
            driverResponse: recoveryState.isRecovered
              ? 'RECOVERED'
              : cognitiveHeadroom.rawStage >= 2
              ? 'MONITORING'
              : 'ATTENTIVE',
            macroMfi: macroAnalysis.mfi,
            macroState: macroAnalysis.macroState,
            forecastTargetThreshold: activeTargetThreshold,
            macroAdvisoryEmitted: macroAnalysis.macroAdvisoryEmitted
          }
        });
      } catch {
        // Non-blocking background log failure ignore
      }
    }

    // Broadcast safety state over WebSockets to frontend
    const io = getIO();
    if (io) {
      io.to('fleet-telemetry').emit('safety:state:update', assessment);
      io.to(`vehicle-${vehicleId}`).emit('safety:state:update', assessment);
    }

    return assessment;
  }
}
