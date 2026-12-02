/**
 * FleetGuard AI - Stage 1 (Macro Fatigue Monitoring) Service
 * 
 * Computes the 10-minute Macro Fatigue Index (MFI) by analyzing rolling 1 Hz aggregates
 * derived from 10 Hz telemetry frames.
 * 
 * Formulations:
 * - Rolling 600s buffer of 1 Hz aggregates: { t, minEar, maxMar, eyeClosedFraction, meanPitch, meanYaw, blinkDurationMs, faceValid }
 * - Excludes faceValid=false seconds. Requires >= 120 valid seconds before MFI is active.
 * - Per-trip pitch baseline = median pitch of first 180s of valid data.
 * - Y_10: count of MAR >= 0.60 events lasting > 2.5s (speech variance filtered).
 * - PERCLOS_10: fraction of valid time with eye closure (EAR < 0.8 * personal baseline).
 * - H_slump: fraction of valid seconds with pitch drop > 15 deg below baseline.
 * - MFI = 0.4 * min(1, Y_10/4) + 0.4 * min(1, PERCLOS_10/0.15) + 0.2 * H_slump, clamped [0, 1].
 * - Hysteresis: advisory ON at MFI >= 0.65, OFF below 0.55, min dwell 60s.
 * - Advisory cooldown: 15 min. Reset on stationary > 10 min.
 * 
 * Invariants:
 * - Deterministic, simulated time (no Date.now()).
 * - State keyed by vehicleId (UUID) only.
 * - Fail-safe: all exceptions caught and neutral state returned.
 */

import { MACRO_FATIGUE_POLICY, MacroState } from '../config/macro-fatigue.policy';

export interface TelemetryFrameInput {
  vehicleId: string;
  ear: number;
  mar?: number;
  pitch?: number;
  yaw?: number;
  speed?: number;
  faceValid?: boolean;
}

export interface Macro1HzAggregate {
  t: number;                  // Timestamp of the 1-second interval (epoch ms)
  minEar: number;
  maxMar: number;
  eyeClosedFraction: number;  // Fraction of frames in second with EAR < 0.8 * baseline
  meanPitch: number;
  meanYaw: number;
  blinkDurationMs: number;
  faceValid: boolean;
  marSamples?: number[];
}

export interface MacroAnalysisResult {
  vehicleId: string;
  mfi: number;
  advisoryActive: boolean;
  macroAdvisoryEmitted: boolean;
  validSecondsCount: number;
  pitchBaselineDeg: number;
  personalEarBaseline: number;
  yawnCount10: number;
  perclos10: number;
  headSlumpFraction: number;
  macroState: MacroState;
  forecastTargetThreshold: number;
}

interface FrameAccumulator {
  secondMs: number;
  ears: number[];
  mars: number[];
  pitches: number[];
  yaws: number[];
  validCount: number;
  totalCount: number;
  closedCount: number;
}

interface VehicleMacroSession {
  vehicleId: string;
  rolling1HzAggregates: Macro1HzAggregate[];
  currentBucket: FrameAccumulator | null;
  validPitchHistory: number[];
  pitchBaselineDeg: number | null;
  validEarHistory: number[];
  earBaseline: number | null;
  advisoryState: boolean;
  lastStateChangeMs: number;
  lastAdvisoryEmittedMs: number | null;
  stationaryStartMs: number | null;
  lastIngestedMs: number;
  // Open mouth candidate tracking across frames
  activeMouthEvent: {
    startMs: number;
    lastMs: number;
    marSamples: number[];
  } | null;
  confirmedYawns: { timestampMs: number }[];
}

export class MacroFatigueService {
  /**
   * Internal per-vehicle state map. Keyed STRICTLY by vehicleId (UUID).
   */
  private static sessions: Map<string, VehicleMacroSession> = new Map();

  /**
   * Resets macro fatigue tracking for a vehicle.
   */
  public static resetMacro(vehicleId: string): void {
    this.sessions.delete(vehicleId);
  }

  /**
   * Helper to retrieve or initialize a vehicle session.
   */
  private static getOrCreateSession(vehicleId: string, timestampMs: number): VehicleMacroSession {
    let session = this.sessions.get(vehicleId);
    if (!session) {
      session = {
        vehicleId,
        rolling1HzAggregates: [],
        currentBucket: null,
        validPitchHistory: [],
        pitchBaselineDeg: null,
        validEarHistory: [],
        earBaseline: null,
        advisoryState: false,
        lastStateChangeMs: timestampMs,
        lastAdvisoryEmittedMs: null,
        stationaryStartMs: null,
        lastIngestedMs: timestampMs,
        activeMouthEvent: null,
        confirmedYawns: []
      };
      this.sessions.set(vehicleId, session);
    }
    return session;
  }

  /**
   * Ingests a telemetry frame (10 Hz or 1 Hz aggregate) with a simulated timestampMs.
   * Failsafe: Never throws.
   */
  public static ingestTelemetryFrame(frame: TelemetryFrameInput, timestampMs: number): void {
    try {
      if (!frame || !frame.vehicleId || typeof timestampMs !== 'number' || isNaN(timestampMs)) {
        return;
      }

      const vehicleId = frame.vehicleId;
      const session = this.getOrCreateSession(vehicleId, timestampMs);
      session.lastIngestedMs = timestampMs;

      // 1. Stationary Vehicle Reset Check
      const speed = frame.speed !== undefined ? frame.speed : 80.0;
      if (speed <= MACRO_FATIGUE_POLICY.stationarySpeedKmh) {
        if (session.stationaryStartMs === null) {
          session.stationaryStartMs = timestampMs;
        } else if (timestampMs - session.stationaryStartMs >= MACRO_FATIGUE_POLICY.stationaryResetMs) {
          // Stationary > 10 min -> Reset buffer
          this.resetMacro(vehicleId);
          return;
        }
      } else {
        session.stationaryStartMs = null;
      }

      const isFaceValid = frame.faceValid !== false;
      const ear = Math.max(0.0, Math.min(1.0, frame.ear ?? 0.30));
      const mar = Math.max(0.0, Math.min(1.0, frame.mar ?? 0.15));
      const pitch = typeof frame.pitch === 'number' && !isNaN(frame.pitch) ? frame.pitch : 0.0;
      const yaw = typeof frame.yaw === 'number' && !isNaN(frame.yaw) ? frame.yaw : 0.0;

      // Determine personal baseline EAR
      const currentEarBaseline = session.earBaseline || MACRO_FATIGUE_POLICY.defaultEarBaseline;
      const isEyeClosed = ear < (MACRO_FATIGUE_POLICY.earClosureRatio * currentEarBaseline);

      // 2. Continuous Mouth Yawn Candidate Event Tracking
      if (isFaceValid && mar >= MACRO_FATIGUE_POLICY.yawnMarThreshold) {
        if (!session.activeMouthEvent) {
          session.activeMouthEvent = {
            startMs: timestampMs,
            lastMs: timestampMs,
            marSamples: [mar]
          };
        } else {
          session.activeMouthEvent.lastMs = timestampMs;
          session.activeMouthEvent.marSamples.push(mar);
        }
      } else {
        if (session.activeMouthEvent) {
          const durationSec = (session.activeMouthEvent.lastMs - session.activeMouthEvent.startMs) / 1000.0;
          if (durationSec >= MACRO_FATIGUE_POLICY.yawnMinDurationSec) {
            // Check mouth movement variance
            const variance = this.calculateVariance(session.activeMouthEvent.marSamples);
            if (variance <= MACRO_FATIGUE_POLICY.speechVarianceThreshold) {
              session.confirmedYawns.push({ timestampMs: session.activeMouthEvent.startMs });
            }
          }
          session.activeMouthEvent = null;
        }
      }

      // 3. 1 Hz Bucket Accumulation
      const frameSecondMs = Math.floor(timestampMs / 1000) * 1000;

      if (!session.currentBucket) {
        session.currentBucket = {
          secondMs: frameSecondMs,
          ears: [ear],
          mars: [mar],
          pitches: [pitch],
          yaws: [yaw],
          validCount: isFaceValid ? 1 : 0,
          totalCount: 1,
          closedCount: isEyeClosed ? 1 : 0
        };
      } else if (session.currentBucket.secondMs === frameSecondMs) {
        // Accumulate within current second
        session.currentBucket.ears.push(ear);
        session.currentBucket.mars.push(mar);
        session.currentBucket.pitches.push(pitch);
        session.currentBucket.yaws.push(yaw);
        session.currentBucket.totalCount++;
        if (isFaceValid) session.currentBucket.validCount++;
        if (isEyeClosed) session.currentBucket.closedCount++;
      } else {
        // Second transition: finalize current bucket into 1 Hz aggregate
        this.flushBucket(session);

        // Start new bucket
        session.currentBucket = {
          secondMs: frameSecondMs,
          ears: [ear],
          mars: [mar],
          pitches: [pitch],
          yaws: [yaw],
          validCount: isFaceValid ? 1 : 0,
          totalCount: 1,
          closedCount: isEyeClosed ? 1 : 0
        };
      }

      // Prune rolling aggregates older than 600 seconds
      const cutoffMs = timestampMs - (MACRO_FATIGUE_POLICY.bufferWindowSec * 1000);
      while (session.rolling1HzAggregates.length > 0 && session.rolling1HzAggregates[0].t < cutoffMs) {
        session.rolling1HzAggregates.shift();
      }

      // Prune yawns older than 600 seconds
      session.confirmedYawns = session.confirmedYawns.filter(y => y.timestampMs >= cutoffMs);
    } catch {
      // Fail-safe: exceptions never interrupt telemetry loop
    }
  }

  /**
   * Finalizes the current 1-second accumulator bucket into a 1 Hz aggregate.
   */
  private static flushBucket(session: VehicleMacroSession): void {
    if (!session.currentBucket || session.currentBucket.totalCount === 0) return;

    const b = session.currentBucket;
    const faceValid = b.validCount > (b.totalCount / 2);
    const minEar = b.ears.length > 0 ? Math.min(...b.ears) : 0.30;
    const maxMar = b.mars.length > 0 ? Math.max(...b.mars) : 0.15;
    const eyeClosedFraction = b.totalCount > 0 ? (b.closedCount / b.totalCount) : 0.0;
    const meanPitch = b.pitches.length > 0 ? (b.pitches.reduce((a, c) => a + c, 0) / b.pitches.length) : 0.0;
    const meanYaw = b.yaws.length > 0 ? (b.yaws.reduce((a, c) => a + c, 0) / b.yaws.length) : 0.0;
    const blinkDurationMs = Math.round(eyeClosedFraction * 1000);

    const aggregate: Macro1HzAggregate = {
      t: b.secondMs,
      minEar,
      maxMar,
      eyeClosedFraction,
      meanPitch,
      meanYaw,
      blinkDurationMs,
      faceValid,
      marSamples: [...b.mars]
    };

    session.rolling1HzAggregates.push(aggregate);

    // Update baseline tracking if face is valid
    if (faceValid) {
      if (session.validPitchHistory.length < MACRO_FATIGUE_POLICY.pitchBaselineSeconds) {
        session.validPitchHistory.push(meanPitch);
        session.pitchBaselineDeg = this.calculateMedian(session.validPitchHistory);
      }
      if (session.validEarHistory.length < MACRO_FATIGUE_POLICY.pitchBaselineSeconds) {
        session.validEarHistory.push(minEar);
        session.earBaseline = this.calculateMedian(session.validEarHistory);
      }
    }
  }

  /**
   * Computes comprehensive Stage 1 Macro Fatigue metrics for a vehicle.
   * Failsafe: Returns safe neutral result on any missing data or error.
   */
  public static getMacroAnalysis(vehicleId: string, currentTimestampMs?: number): MacroAnalysisResult {
    const safeNeutral: MacroAnalysisResult = {
      vehicleId,
      mfi: 0.0,
      advisoryActive: false,
      macroAdvisoryEmitted: false,
      validSecondsCount: 0,
      pitchBaselineDeg: 0.0,
      personalEarBaseline: MACRO_FATIGUE_POLICY.defaultEarBaseline,
      yawnCount10: 0,
      perclos10: 0.0,
      headSlumpFraction: 0.0,
      macroState: 'INACTIVE',
      forecastTargetThreshold: MACRO_FATIGUE_POLICY.forecastTargetThresholdDefault
    };

    try {
      const session = this.sessions.get(vehicleId);
      if (!session) {
        return safeNeutral;
      }

      const timestampMs = currentTimestampMs !== undefined ? currentTimestampMs : session.lastIngestedMs;

      // Flush any partially accumulated bucket so latest second is accounted for
      if (session.currentBucket && session.currentBucket.secondMs < Math.floor(timestampMs / 1000) * 1000) {
        this.flushBucket(session);
        session.currentBucket = null;
      }

      // Check active mouth event in case a yawn is still underway
      if (session.activeMouthEvent) {
        const durationSec = (session.activeMouthEvent.lastMs - session.activeMouthEvent.startMs) / 1000.0;
        if (durationSec >= MACRO_FATIGUE_POLICY.yawnMinDurationSec) {
          const variance = this.calculateVariance(session.activeMouthEvent.marSamples);
          if (variance <= MACRO_FATIGUE_POLICY.speechVarianceThreshold) {
            const alreadyLogged = session.confirmedYawns.some(
              y => Math.abs(y.timestampMs - session.activeMouthEvent!.startMs) < 2000
            );
            if (!alreadyLogged) {
              session.confirmedYawns.push({ timestampMs: session.activeMouthEvent.startMs });
            }
          }
        }
      }

      // 1. Exclude faceValid=false seconds
      const validAggregates = session.rolling1HzAggregates.filter(a => a.faceValid);
      const validSecondsCount = validAggregates.length;

      // Quality gate: require >= 120 valid seconds before MFI is active
      if (validSecondsCount < MACRO_FATIGUE_POLICY.minValidSeconds) {
        return {
          ...safeNeutral,
          validSecondsCount,
          pitchBaselineDeg: session.pitchBaselineDeg || 0.0,
          personalEarBaseline: session.earBaseline || MACRO_FATIGUE_POLICY.defaultEarBaseline,
          macroState: 'INACTIVE'
        };
      }

      // 2. Baselines
      const pitchBaseline = session.pitchBaselineDeg !== null
        ? session.pitchBaselineDeg
        : this.calculateMedian(validAggregates.map(a => a.meanPitch));

      const earBaseline = session.earBaseline !== null
        ? session.earBaseline
        : MACRO_FATIGUE_POLICY.defaultEarBaseline;

      // 3. Y_10: Count of confirmed yawn events within the rolling window
      // Also inspect runs of maxMar >= 0.60 in valid aggregates for aggregate-level inputs
      const aggregateRuns = this.detectYawnRunsFromAggregates(validAggregates);
      const allYawnTimestamps = new Set([
        ...session.confirmedYawns.map(y => y.timestampMs),
        ...aggregateRuns
      ]);
      const yawnCount10 = allYawnTimestamps.size;

      // 4. PERCLOS_10: fraction of valid time with eye closure
      let totalEyeClosure = 0;
      for (const agg of validAggregates) {
        totalEyeClosure += agg.eyeClosedFraction;
      }
      const perclos10 = Math.round((totalEyeClosure / validSecondsCount) * 10000) / 10000;

      // 5. H_slump: fraction of valid seconds with pitch drop > 15 deg below baseline
      let slumpCount = 0;
      for (const agg of validAggregates) {
        if ((pitchBaseline - agg.meanPitch) > MACRO_FATIGUE_POLICY.pitchDropDeg) {
          slumpCount++;
        }
      }
      const headSlumpFraction = Math.round((slumpCount / validSecondsCount) * 10000) / 10000;

      // 6. MFI Formula
      // MFI = 0.4*min(1, Y_10/4) + 0.4*min(1, PERCLOS_10/0.15) + 0.2*H_slump, clamped [0,1]
      const yawnTerm = Math.min(1.0, yawnCount10 / MACRO_FATIGUE_POLICY.yawnCap);
      const perclosTerm = Math.min(1.0, perclos10 / MACRO_FATIGUE_POLICY.perclosDivisor);
      const slumpTerm = Math.min(1.0, headSlumpFraction);

      const rawMfi = (
        MACRO_FATIGUE_POLICY.weightYawn * yawnTerm +
        MACRO_FATIGUE_POLICY.weightPerclos * perclosTerm +
        MACRO_FATIGUE_POLICY.weightSlump * slumpTerm
      );
      const mfi = Math.round(Math.max(0.0, Math.min(1.0, rawMfi)) * 10000) / 10000;

      // 7. Hysteresis & Anti-Flapping Evaluation
      // State transition and target threshold shift (0.40) follow hysteresis only:
      // ON >= 0.65, OFF < 0.55, with 60s min dwell.
      const canDwell = (timestampMs - session.lastStateChangeMs) >= MACRO_FATIGUE_POLICY.minDwellMs;

      if (!session.advisoryState) {
        // Currently OFF: transition to ON if MFI >= 0.65 and min dwell elapsed
        if (mfi >= MACRO_FATIGUE_POLICY.advisoryOnMfi && canDwell) {
          session.advisoryState = true;
          session.lastStateChangeMs = timestampMs;
        }
      } else {
        // Currently ON: transition to OFF if MFI < 0.55 and min dwell elapsed
        if (mfi < MACRO_FATIGUE_POLICY.advisoryOffMfi && canDwell) {
          session.advisoryState = false;
          session.lastStateChangeMs = timestampMs;
        }
      }

      // 8. Advisory Emission Rate Limiting (900s cooldown rate-limits message / voice note ONLY)
      let macroAdvisoryEmitted = false;
      if (session.advisoryState) {
        const cooldownPassed = session.lastAdvisoryEmittedMs === null ||
          (timestampMs - session.lastAdvisoryEmittedMs) >= MACRO_FATIGUE_POLICY.advisoryCooldownMs;

        if (cooldownPassed) {
          macroAdvisoryEmitted = true;
          session.lastAdvisoryEmittedMs = timestampMs;
        }
      }

      const macroState: MacroState = session.advisoryState ? 'ADVISORY_ACTIVE' : 'MONITORING';
      const forecastTargetThreshold = session.advisoryState
        ? MACRO_FATIGUE_POLICY.forecastTargetThresholdStage1On
        : MACRO_FATIGUE_POLICY.forecastTargetThresholdDefault;

      return {
        vehicleId,
        mfi,
        advisoryActive: session.advisoryState,
        macroAdvisoryEmitted,
        validSecondsCount,
        pitchBaselineDeg: Math.round(pitchBaseline * 10) / 10,
        personalEarBaseline: Math.round(earBaseline * 1000) / 1000,
        yawnCount10,
        perclos10,
        headSlumpFraction,
        macroState,
        forecastTargetThreshold
      };
    } catch {
      return safeNeutral;
    }
  }

  /**
   * Returns dynamic Stage 2 thresholds based on active Stage 1 state.
   */
  public static getDynamicStage2Thresholds(vehicleId: string): { forecastTargetThreshold: number } {
    try {
      const session = this.sessions.get(vehicleId);
      if (session && session.advisoryState) {
        return { forecastTargetThreshold: MACRO_FATIGUE_POLICY.forecastTargetThresholdStage1On };
      }
    } catch {
      // Fail-safe
    }
    return { forecastTargetThreshold: MACRO_FATIGUE_POLICY.forecastTargetThresholdDefault };
  }

  /**
   * Helper to detect yawn runs from aggregate array (duration >= 2.5s with low MAR variance).
   */
  private static detectYawnRunsFromAggregates(aggregates: Macro1HzAggregate[]): number[] {
    const yawnStarts: number[] = [];
    let currentRun: { startMs: number; samples: number[] } | null = null;

    for (let i = 0; i < aggregates.length; i++) {
      const agg = aggregates[i];
      if (agg.faceValid && agg.maxMar >= MACRO_FATIGUE_POLICY.yawnMarThreshold) {
        const samples = agg.marSamples && agg.marSamples.length > 0 ? agg.marSamples : [agg.maxMar];
        if (!currentRun) {
          currentRun = { startMs: agg.t, samples: [...samples] };
        } else {
          currentRun.samples.push(...samples);
        }
      } else {
        if (currentRun) {
          // Duration in seconds: (consecutive aggregate count or timestamp span)
          const spanSec = (agg.t - currentRun.startMs) / 1000.0;
          if (spanSec >= MACRO_FATIGUE_POLICY.yawnMinDurationSec) {
            const variance = this.calculateVariance(currentRun.samples);
            if (variance <= MACRO_FATIGUE_POLICY.speechVarianceThreshold) {
              yawnStarts.push(currentRun.startMs);
            }
          }
          currentRun = null;
        }
      }
    }

    if (currentRun && aggregates.length > 0) {
      const lastT = aggregates[aggregates.length - 1].t;
      const spanSec = (lastT - currentRun.startMs + 1000) / 1000.0;
      if (spanSec >= MACRO_FATIGUE_POLICY.yawnMinDurationSec) {
        const variance = this.calculateVariance(currentRun.samples);
        if (variance <= MACRO_FATIGUE_POLICY.speechVarianceThreshold) {
          yawnStarts.push(currentRun.startMs);
        }
      }
    }

    return yawnStarts;
  }

  /**
   * Helper to compute variance of a series.
   */
  public static calculateVariance(values: number[]): number {
    if (!values || values.length <= 1) return 0.0;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    let ss = 0.0;
    for (const v of values) {
      const diff = v - mean;
      ss += diff * diff;
    }
    return ss / values.length;
  }

  /**
   * Helper to compute median of a series.
   */
  public static calculateMedian(values: number[]): number {
    if (!values || values.length === 0) return 0.0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 !== 0) {
      return sorted[mid];
    }
    return (sorted[mid - 1] + sorted[mid]) / 2.0;
  }

  /**
   * Primes a session with synthetic fatigue data for UI live screenshot demonstration.
   */
  public static primeSessionForDemo(vehicleId: string, advisoryActive: boolean, timestampMs = Date.now()): void {
    const session = this.getOrCreateSession(vehicleId, timestampMs);
    session.advisoryState = advisoryActive;
    session.lastStateChangeMs = timestampMs - 120000;
    session.lastAdvisoryEmittedMs = advisoryActive ? timestampMs - 60000 : null;
    session.pitchBaselineDeg = 0.0;
    session.earBaseline = 0.30;
    session.rolling1HzAggregates = [];
    const now = timestampMs;
    for (let s = 250; s >= 0; s--) {
      session.rolling1HzAggregates.push({
        t: now - (s * 1000),
        minEar: advisoryActive ? 0.20 : 0.30,
        maxMar: advisoryActive ? 0.72 : 0.15,
        eyeClosedFraction: advisoryActive ? 0.12 : 0.02,
        meanPitch: advisoryActive ? -18.0 : 0.0,
        meanYaw: 0.0,
        blinkDurationMs: 250,
        faceValid: true
      });
    }
    if (advisoryActive) {
      session.confirmedYawns = [
        { timestampMs: now - 150000 },
        { timestampMs: now - 110000 },
        { timestampMs: now - 70000 },
        { timestampMs: now - 30000 }
      ];
    } else {
      session.confirmedYawns = [];
    }
  }
}
