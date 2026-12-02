/**
 * FleetGuard AI - Workload-Gated Intervention Dispatcher
 * 
 * Intercepts forecast-triggered proactive escalations to verify current driver workload.
 * 
 * RATIONALE:
 * Forecast-triggered escalation is delayed during a high-workload maneuver because an abrupt
 * warning or acoustic alert during active cornering or evasive steering may cause a startle reflex
 * and increase immediate driving risk. The forecast remains active and is reevaluated once the
 * maneuver subsides.
 * 
 * CRITICAL SAFETY INVARIANT:
 * The existing reactive emergency path (CH_I <= 0.30 or Stage 3 fatigue) is NEVER delayed
 * or blocked by this gate.
 */

import { FORECAST_INTERVENTION_POLICY, ForecastTier } from '../config/forecast.policy';

export interface PendingForecastEscalation {
  vehicleId: string;
  driverId?: string;
  tripId?: string;
  selectedTier: ForecastTier;
  chI: number;
  predictedSecondsToCritical: number | null;
  forecastConfidence: number;
  delayStartedAt: number;
  steerRate: number;
  latAccel: number;
  delayReason: string;
}

export interface WorkloadGateEvaluation {
  isHighWorkload: boolean;
  workloadState: 'NOMINAL' | 'HIGH_WORKLOAD_MANEUVER';
  interventionDelayed: boolean;
  delayReason?: string;
  effectiveTier: ForecastTier;
  delayDurationMs?: number;
}

export class WorkloadGateService {
  /**
   * Pending delayed escalations waiting for maneuver completion.
   * Key: vehicleId
   */
  private static pendingEscalations: Map<string, PendingForecastEscalation> = new Map();

  /**
   * Evaluates if the current vehicle kinematics represent a high-workload maneuver.
   * Matches the existing kinematics thresholds used in SafetyStateEngine:
   * Steering rate > 10.0 deg/s (normalized > 0.4) or lateral acceleration > 0.14g (normalized > 0.4).
   */
  public static isHighWorkloadManeuver(steerRate: number, latAccel: number): boolean {
    const normSteerRate = Math.min(1.0, Math.abs(steerRate) / 25.0);
    const normLatAccel = Math.min(1.0, Math.abs(latAccel) / 0.35);
    return normSteerRate > 0.4 || normLatAccel > 0.4;
  }

  /**
   * Evaluates whether a forecast-triggered intervention tier can proceed immediately or must be delayed.
   */
  public static evaluateGate(
    vehicleId: string,
    driverId: string | undefined,
    tripId: string | undefined,
    proposedTier: ForecastTier,
    chI: number,
    predictedSecondsToCritical: number | null,
    forecastConfidence: number,
    steerRate: number,
    latAccel: number,
    timestampMs: number = Date.now()
  ): WorkloadGateEvaluation {
    const now = timestampMs;
    const isHighWorkload = this.isHighWorkloadManeuver(steerRate, latAccel);
    const workloadState = isHighWorkload ? 'HIGH_WORKLOAD_MANEUVER' : 'NOMINAL';

    // If no intervention is proposed or forecast is inactive, clear any stale pending escalation
    if (proposedTier === 'NONE') {
      this.pendingEscalations.delete(vehicleId);
      return {
        isHighWorkload,
        workloadState,
        interventionDelayed: false,
        effectiveTier: 'NONE'
      };
    }

    // Check if vehicle is currently performing a high-workload maneuver
    if (isHighWorkload) {
      // Forecast escalation is delayed because vehicle is undergoing a high-workload steering/cornering maneuver
      const delayReason = `Forecast escalation delayed because vehicle is currently undergoing high-workload maneuver (|a_lat|=${latAccel.toFixed(2)}g, SteerRate=${steerRate.toFixed(1)}°/s).`;

      let pending = this.pendingEscalations.get(vehicleId);
      if (!pending) {
        pending = {
          vehicleId,
          driverId,
          tripId,
          selectedTier: proposedTier,
          chI,
          predictedSecondsToCritical,
          forecastConfidence,
          delayStartedAt: now,
          steerRate,
          latAccel,
          delayReason
        };
        this.pendingEscalations.set(vehicleId, pending);
      } else {
        // Update pending with latest tier and telemetry
        pending.selectedTier = proposedTier;
        pending.chI = chI;
        pending.predictedSecondsToCritical = predictedSecondsToCritical;
        pending.forecastConfidence = forecastConfidence;
        pending.steerRate = steerRate;
        pending.latAccel = latAccel;
      }

      const delayDurationMs = now - pending.delayStartedAt;

      return {
        isHighWorkload: true,
        workloadState: 'HIGH_WORKLOAD_MANEUVER',
        interventionDelayed: true,
        delayReason,
        effectiveTier: 'NONE', // Suppress proactive dispatch until maneuver subsides
        delayDurationMs
      };
    }

    // Vehicle is in NOMINAL driving kinematics (maneuver ended or normal cruising)
    const existingPending = this.pendingEscalations.get(vehicleId);
    if (existingPending) {
      const delayDurationMs = now - existingPending.delayStartedAt;
      this.pendingEscalations.delete(vehicleId);

      return {
        isHighWorkload: false,
        workloadState: 'NOMINAL',
        interventionDelayed: false,
        effectiveTier: proposedTier,
        delayDurationMs
      };
    }

    // Normal proactive dispatch without delay
    return {
      isHighWorkload: false,
      workloadState: 'NOMINAL',
      interventionDelayed: false,
      effectiveTier: proposedTier
    };
  }

  /**
   * Resets any pending delayed escalation for a vehicle (e.g. on driver recovery or trip end).
   */
  public static clearPending(vehicleId: string): void {
    this.pendingEscalations.delete(vehicleId);
  }

  /**
   * Retrieves current pending escalation for a vehicle if one exists.
   */
  public static getPending(vehicleId: string): PendingForecastEscalation | undefined {
    return this.pendingEscalations.get(vehicleId);
  }
}
