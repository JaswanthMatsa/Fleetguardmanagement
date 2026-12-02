/**
 * FleetGuard AI - Dynamic Biometric Recovery Engine
 * Patentable Technology: Exponential Decay Recovery Window (T_rec) & Anti-Flapping Lock
 * 
 * Computes Dynamic Recovery Window:
 * T_rec = T_base * exp(0.15 * t_session) * (1 + sigma_cumulative)
 */

import { ForecastEngine } from './forecast.engine';
import { WorkloadGateService } from './workload-gate.service';
import { MacroFatigueService } from './macro-fatigue.service';

export interface RecoverySessionState {
  vehicleId: string;
  driverId?: string;
  activeStage: number;              // Current alert stage (2 or 3)
  attentiveObservationStart: number | null; // Timestamp (ms) when EAR >= 0.25 began
  requiredRecoveryWindowSec: number; // Computed T_rec
  observedAttentiveSec: number;     // Current continuous seconds of EAR >= 0.25
  isRecovered: boolean;
  lastUpdated: number;
}

export class RecoveryEngine {
  private static baseWindowSec = 2.5; // T_base
  private static activeSessions: Map<string, RecoverySessionState> = new Map();

  /**
   * Computes the dynamic recovery window duration T_rec (seconds).
   */
  public static calculateRecoveryWindow(sessionHours: number, cumulativeStrain: number): number {
    const tBase = this.baseWindowSec;
    const sessionExponent = Math.exp(0.15 * Math.max(0.1, sessionHours));
    const strainFactor = 1.0 + Math.min(2.0, cumulativeStrain * 0.15);

    const tRec = tBase * sessionExponent * strainFactor;
    return Math.round(tRec * 10) / 10; // Round to 1 decimal place
  }

  /**
   * Evaluates continuous recovery progress.
   * Single-frame blinks or brief awakenings MUST NOT clear the alert.
   */
  public static updateRecoveryState(
    vehicleId: string,
    driverId: string | undefined,
    currentEar: number,
    currentRawStage: number,
    sessionHours = 2.5,
    cumulativeStrain = 1,
    currentTimeMs: number = Date.now()
  ): RecoverySessionState {
    const now = currentTimeMs;
    let session = this.activeSessions.get(vehicleId);

    if (!session) {
      const requiredTRec = this.calculateRecoveryWindow(sessionHours, cumulativeStrain);
      session = {
        vehicleId,
        driverId,
        activeStage: currentRawStage,
        attentiveObservationStart: null,
        requiredRecoveryWindowSec: requiredTRec,
        observedAttentiveSec: 0.0,
        isRecovered: currentRawStage === 0,
        lastUpdated: now
      };
      this.activeSessions.set(vehicleId, session);
    }

    // If an alert is triggered (Stage 2 or 3), lock in the recovery requirement
    if (currentRawStage >= 2 && session.activeStage < currentRawStage) {
      session.activeStage = currentRawStage;
      session.requiredRecoveryWindowSec = this.calculateRecoveryWindow(sessionHours, cumulativeStrain);
      session.attentiveObservationStart = null;
      session.observedAttentiveSec = 0.0;
      session.isRecovered = false;
    }

    // Evaluate Attentive Recovery Condition (EAR >= 0.25)
    if (session.activeStage >= 2) {
      if (currentEar >= 0.25) {
        if (session.attentiveObservationStart === null) {
          session.attentiveObservationStart = now;
        }
        session.observedAttentiveSec = (now - session.attentiveObservationStart) / 1000.0;

        if (session.observedAttentiveSec >= session.requiredRecoveryWindowSec) {
          session.isRecovered = true;
          session.activeStage = 0;
          session.attentiveObservationStart = null;
          session.observedAttentiveSec = 0.0;

          // Reset rolling forecast buffer and clear pending gates for this vehicle only
          ForecastEngine.resetForecast(vehicleId);
          WorkloadGateService.clearPending(vehicleId);
        }
      } else {
        // Driver eyes dropped below threshold again -> RESET observation timer immediately
        session.attentiveObservationStart = null;
        session.observedAttentiveSec = 0.0;
        session.isRecovered = false;
      }
    } else {
      session.isRecovered = true;
      session.observedAttentiveSec = 0.0;
    }

    session.lastUpdated = now;
    return session;
  }

  public static getSessionState(vehicleId: string): RecoverySessionState | undefined {
    return this.activeSessions.get(vehicleId);
  }

  public static resetRecoveryState(vehicleId: string): void {
    this.activeSessions.delete(vehicleId);
    MacroFatigueService.resetMacro(vehicleId);
  }
}
