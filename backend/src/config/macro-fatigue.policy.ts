/**
 * FleetGuard AI - Stage 1 (Macro Fatigue Monitoring) Policy Configuration
 * 
 * Centralized policy constants governing:
 * 1. 600s rolling window & 1 Hz aggregation from 10 Hz telemetry frames
 * 2. Data sufficiency thresholds (minimum 120 valid seconds, 180s pitch baseline)
 * 3. Biomarker thresholds: Yawn (Y_10), Eye closure (PERCLOS_10), Head slump (H_slump)
 * 4. Macro Fatigue Index (MFI) weights and clamping
 * 5. Hysteresis band (0.65 ON, 0.55 OFF), 60s minimum dwell, 15 min advisory cooldown
 * 6. Stationary vehicle reset (10 minutes)
 * 7. Dynamic Stage 2 target threshold shift (0.30 -> 0.40)
 */

export const MACRO_FATIGUE_POLICY = {
  /**
   * Rolling window buffer duration in seconds (10 minutes).
   */
  bufferWindowSec: 600,

  /**
   * Expected ingestion frequency in Hz.
   */
  frameRateHz: 10,

  /**
   * Aggregate bucket duration in seconds (1 Hz).
   */
  aggregationWindowSec: 1,

  /**
   * Minimum valid face-tracking seconds required before MFI can become active.
   */
  minValidSeconds: 120,

  /**
   * Duration in seconds of valid data used to compute personal pitch baseline.
   */
  pitchBaselineSeconds: 180,

  /**
   * Default personal baseline EAR when not yet computed from driver baseline.
   */
  defaultEarBaseline: 0.30,

  /**
   * Ratio of personal baseline EAR below which eye closure is registered.
   * Eye closure = EAR < 0.8 * personalBaselineEar
   */
  earClosureRatio: 0.80,

  /**
   * Mouth Aspect Ratio (MAR) threshold to qualify as a yawn candidate.
   */
  yawnMarThreshold: 0.60,

  /**
   * Minimum duration in seconds of continuous MAR >= 0.60 to count as a yawn event.
   */
  yawnMinDurationSec: 2.5,

  /**
   * Variance threshold for mouth movement.
   * Yawning exhibits sustained open mouth with low variance; speech exhibits high variance.
   */
  speechVarianceThreshold: 0.008,

  /**
   * Maximum yawn count cap in 10-minute window for MFI computation.
   */
  yawnCap: 4,

  /**
   * Divisor for PERCLOS_10 normalization.
   */
  perclosDivisor: 0.15,

  /**
   * Head slump threshold: angular pitch drop in degrees below baseline pitch.
   */
  pitchDropDeg: 15.0,

  /**
   * MFI Weights:
   * MFI = 0.4 * min(1, Y_10/4) + 0.4 * min(1, PERCLOS_10/0.15) + 0.2 * H_slump
   */
  weightYawn: 0.4,
  weightPerclos: 0.4,
  weightSlump: 0.2,

  /**
   * Hysteresis thresholds for advisory state:
   * ON at MFI >= 0.65
   * OFF below 0.55
   */
  advisoryOnMfi: 0.65,
  advisoryOffMfi: 0.55,

  /**
   * Minimum dwell time in milliseconds before advisory state can toggle.
   * Prevents flapping.
   */
  minDwellMs: 60_000, // 60 seconds

  /**
   * Advisory cooldown duration in milliseconds.
   * Prevents rapid repeated advisories within 15 minutes.
   */
  advisoryCooldownMs: 15 * 60 * 1000, // 900,000 ms (15 min)

  /**
   * Vehicle stationary speed threshold in km/h.
   */
  stationarySpeedKmh: 1.0,

  /**
   * Duration in milliseconds of stationary status before rolling buffer resets.
   */
  stationaryResetMs: 10 * 60 * 1000, // 600,000 ms (10 min)

  /**
   * Stage 2 Forecast Target Thresholds:
   * Default: 0.30
   * When Stage 1 Advisory is ON: shifts to 0.40
   */
  forecastTargetThresholdDefault: 0.30,
  forecastTargetThresholdStage1On: 0.40,

  /**
   * Tier 1 Advisory Alert Text.
   */
  tier1Text: 'Fatigue Accumulating: Consider planning a rest stop within 15 mins.',

  /**
   * Optional in-cabin voice note text.
   */
  voiceNote: 'Fatigue accumulating: please plan a rest stop soon.'
};

export type MacroState = 'INACTIVE' | 'MONITORING' | 'ADVISORY_ACTIVE';
