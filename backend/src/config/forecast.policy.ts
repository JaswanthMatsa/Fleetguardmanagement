/**
 * FleetGuard AI - Predictive Time-to-Critical Forecasting & Intervention Policy Configuration
 * 
 * Centralized policy constants governing:
 * 1. Historical buffer temporal window
 * 2. Statistical confidence thresholds for forecasting
 * 3. Severity-scaling time-to-critical thresholds (Tiers 1, 2, 3)
 * 4. High-workload maneuver gating delay durations
 */

export const FORECAST_INTERVENTION_POLICY = {
  /**
   * The critical Cognitive Headroom Index (CH_I) threshold where severe cognitive failure occurs.
   * Matches the existing system's CRITICAL_STRAIN threshold (0.30).
   */
  criticalThreshold: 0.30,

  /**
   * Target threshold used for predictive time-to-critical forecasting.
   * Default is 0.30. Shifts dynamically to 0.40 when Stage 1 Macro Fatigue advisory is ON.
   */
  forecastTargetThreshold: 0.30,

  /**
   * Maximum duration in seconds to retain in the rolling CH_I history buffer.
   * Telemetry is 10Hz; a 75-second window provides enough context for trend detection without memory bloat.
   */
  bufferWindowSec: 75,

  /**
   * Minimum duration in seconds of continuous CH_I history required before generating any forecast.
   * Prevents premature predictions on fresh trips or immediately after a recovery reset.
   */
  minHistoryDurationSec: 10,

  /**
   * Minimum number of discrete telemetry samples required in the buffer before fitting linear regression.
   */
  minSampleCount: 15,

  /**
   * Minimum statistical confidence score (0.0 to 1.0) based on regression quality (R^2)
   * and temporal variance required before a forecast can trigger an intervention.
   */
  minConfidence: 0.35,

  /**
   * Maximum forecast horizon in seconds. Extrapolations beyond this horizon (e.g. >10 minutes)
   * are capped or treated as non-urgent to avoid unrealistic extrapolation over unobserved time.
   */
  maxForecastHorizonSec: 600,

  /**
   * Severity Scaling Tier Thresholds:
   * - Time to critical > 180 seconds (3 min)  -> Tier 1: Visual / gentle advisory
   * - Time to critical 60 to 180 seconds      -> Tier 2: Haptic / strong warning
   * - Time to critical < 60 seconds (1 min)   -> Tier 3: Acoustic emergency / auto-decel simulation
   */
  tier1_min_seconds: 180,
  tier2_min_seconds: 60,
  tier3_max_seconds: 60,

  /**
   * High-Workload Maneuver Gating:
   * Duration in milliseconds to hold/delay forecast-triggered escalations during heavy steering or cornering.
   */
  maneuverDelayMs: 3000
};

export type ForecastTier = 'NONE' | 'TIER_1_VISUAL' | 'TIER_2_HAPTIC' | 'TIER_3_ACOUSTIC_EMERGENCY';
