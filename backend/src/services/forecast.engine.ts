/**
 * FleetGuard AI - Predictive Time-to-Critical Forecast Engine
 * 
 * Computes linear regression over bounded rolling Cognitive Headroom Index (CH_I) telemetry history.
 * Determines the expected time remaining before reaching the critical cognitive threshold,
 * scores statistical trend confidence (R^2 + temporal variance), and scales intervention tiers.
 * 
 * Implemented in pure TypeScript with ZERO external dependencies for complete inspectability.
 */

import { FORECAST_INTERVENTION_POLICY, ForecastTier } from '../config/forecast.policy';

export interface CHISample {
  timestamp: number; // Epoch milliseconds
  chI: number;       // Cognitive Headroom Index [0.0 - 1.0]
}

export interface ForecastResult {
  predictedSecondsToCritical: number | null; // Seconds until CH_I <= criticalThreshold
  forecastConfidence: number;                // Statistical confidence score [0.0 - 1.0]
  forecastSlope: number | null;              // Rate of CH_I change per second (negative = declining)
  forecastActive: boolean;                  // True if valid declining trend with sufficient confidence
  selectedTier: ForecastTier;               // Recommended proactive intervention tier
  historyDurationSec: number;               // Current span of buffered history in seconds
  sampleCount: number;                      // Number of samples in the rolling buffer
  recentHistory: CHISample[];               // Downsampled recent history for UI sparkline display
}

export class ForecastEngine {
  /**
   * Per-vehicle bounded rolling CH_I telemetry buffers.
   * Key: vehicleId
   */
  private static vehicleBuffers: Map<string, CHISample[]> = new Map();

  /**
   * Resets the forecast history buffer for a specific vehicle.
   * Triggered when sustained driver recovery is confirmed so the next forecast
   * begins from clean post-recovery baseline data.
   */
  public static resetForecast(vehicleId: string): void {
    this.vehicleBuffers.delete(vehicleId);
  }

  /**
   * Ingests a new CH_I sample for a vehicle, maintains the bounded temporal window,
   * fits linear regression, and computes predictive time-to-critical forecasting.
   * 
   * Failsafe: Never throws an uncaught exception. If an error occurs, returns safe default state.
   */
  public static updateAndForecast(
    vehicleId: string,
    currentChI: number,
    timestamp: number = Date.now(),
    forecastTargetThreshold: number = FORECAST_INTERVENTION_POLICY.forecastTargetThreshold
  ): ForecastResult {
    // Default safe fallback result
    const safeFallback: ForecastResult = {
      predictedSecondsToCritical: null,
      forecastConfidence: 0.0,
      forecastSlope: null,
      forecastActive: false,
      selectedTier: 'NONE',
      historyDurationSec: 0,
      sampleCount: 0,
      recentHistory: []
    };

    try {
      // Validate inputs
      if (typeof currentChI !== 'number' || isNaN(currentChI) || !isFinite(currentChI)) {
        return safeFallback;
      }

      // Clamp CH_I to valid range [0.0, 1.0]
      const boundedChI = Math.max(0.0, Math.min(1.0, currentChI));

      // Retrieve or initialize vehicle buffer
      let buffer = this.vehicleBuffers.get(vehicleId);
      if (!buffer) {
        buffer = [];
        this.vehicleBuffers.set(vehicleId, buffer);
      }

      // Push current sample
      buffer.push({ timestamp, chI: boundedChI });

      // Prune samples older than the bufferWindowSec (e.g. 75 seconds)
      const cutoffTime = timestamp - (FORECAST_INTERVENTION_POLICY.bufferWindowSec * 1000);
      while (buffer.length > 0 && buffer[0].timestamp < cutoffTime) {
        buffer.shift();
      }

      const sampleCount = buffer.length;
      if (sampleCount < 2) {
        return {
          ...safeFallback,
          sampleCount,
          recentHistory: [...buffer]
        };
      }

      const startTime = buffer[0].timestamp;
      const historyDurationSec = Math.max(0, (timestamp - startTime) / 1000.0);

      // Downsampled history for visualization sparklines (up to 30 evenly distributed points)
      const recentHistory = this.downsampleHistory(buffer, 30);

      // Check minimum sample and temporal sufficiency
      if (
        historyDurationSec < FORECAST_INTERVENTION_POLICY.minHistoryDurationSec ||
        sampleCount < FORECAST_INTERVENTION_POLICY.minSampleCount
      ) {
        return {
          predictedSecondsToCritical: null,
          forecastConfidence: 0.0,
          forecastSlope: null,
          forecastActive: false,
          selectedTier: 'NONE',
          historyDurationSec: Math.round(historyDurationSec * 10) / 10,
          sampleCount,
          recentHistory
        };
      }

      // Perform Ordinary Least Squares (OLS) Linear Regression: CH_I(t) = intercept + slope * t
      // Time t is normalized in seconds relative to startTime to avoid large numerical issues
      let sumT = 0;
      let sumY = 0;
      for (let i = 0; i < sampleCount; i++) {
        const t = (buffer[i].timestamp - startTime) / 1000.0;
        const y = buffer[i].chI;
        sumT += t;
        sumY += y;
      }

      const meanT = sumT / sampleCount;
      const meanY = sumY / sampleCount;

      let numerator = 0;
      let denominator = 0;
      let ssTot = 0;

      for (let i = 0; i < sampleCount; i++) {
        const t = (buffer[i].timestamp - startTime) / 1000.0;
        const y = buffer[i].chI;
        const diffT = t - meanT;
        const diffY = y - meanY;

        numerator += diffT * diffY;
        denominator += diffT * diffT;
        ssTot += diffY * diffY;
      }

      // Check for zero time variance
      if (denominator < 1e-8) {
        return {
          ...safeFallback,
          historyDurationSec: Math.round(historyDurationSec * 10) / 10,
          sampleCount,
          recentHistory
        };
      }

      const slope = numerator / denominator; // Rate of change in CH_I per second
      const intercept = meanY - (slope * meanT);

      // Compute Residual Sum of Squares (SS_res) and Coefficient of Determination (R^2)
      let ssRes = 0;
      for (let i = 0; i < sampleCount; i++) {
        const t = (buffer[i].timestamp - startTime) / 1000.0;
        const y = buffer[i].chI;
        const predictedY = intercept + (slope * t);
        const residual = y - predictedY;
        ssRes += residual * residual;
      }

      const rSquared = ssTot > 1e-6 ? Math.max(0, 1.0 - (ssRes / ssTot)) : 0.0;

      // Data sufficiency factor based on history duration (reaches 1.0 at 30 seconds)
      const durationFactor = Math.min(1.0, historyDurationSec / 30.0);
      // Sample count factor (reaches 1.0 at 30 samples)
      const sampleFactor = Math.min(1.0, sampleCount / 30.0);

      // Statistical confidence combines regression goodness-of-fit with sample volume
      const rawConfidence = rSquared * durationFactor * sampleFactor;
      const forecastConfidence = Math.round(Math.max(0.0, Math.min(1.0, rawConfidence)) * 100) / 100;
      const roundedSlope = Math.round(slope * 100000) / 100000;

      const targetThreshold = forecastTargetThreshold !== undefined
        ? forecastTargetThreshold
        : FORECAST_INTERVENTION_POLICY.forecastTargetThreshold;

      // Case 1: Current CH_I is already at or below target threshold
      if (boundedChI <= targetThreshold) {
        // True reactive threshold is criticalThreshold (0.30).
        // If boundedChI <= criticalThreshold, it is in true critical failure -> TIER_3.
        // If boundedChI > criticalThreshold (i.e. in (0.30, targetThreshold]):
        // Proactive tier is capped at TIER_2_HAPTIC while CH_I > 0.30,
        // unless the forecast to true 0.30 is <= tier3_max_seconds (60s).
        let tier: ForecastTier = 'TIER_3_ACOUSTIC_EMERGENCY';
        let predSec = 0;
        if (boundedChI > FORECAST_INTERVENTION_POLICY.criticalThreshold) {
          const timeToTrueCritical = (slope < -0.0001)
            ? (boundedChI - FORECAST_INTERVENTION_POLICY.criticalThreshold) / Math.abs(slope)
            : Infinity;
          if (timeToTrueCritical > FORECAST_INTERVENTION_POLICY.tier3_max_seconds) {
            tier = 'TIER_2_HAPTIC';
          }
          predSec = Math.round((boundedChI - FORECAST_INTERVENTION_POLICY.criticalThreshold) / Math.max(0.0001, Math.abs(slope)));
        }

        return {
          predictedSecondsToCritical: predSec,
          forecastConfidence: Math.max(0.80, forecastConfidence),
          forecastSlope: roundedSlope,
          forecastActive: true,
          selectedTier: tier,
          historyDurationSec: Math.round(historyDurationSec * 10) / 10,
          sampleCount,
          recentHistory
        };
      }

      // Case 2: Slope is flat or improving (slope >= -0.0001 CH_I / sec)
      if (slope >= -0.0001) {
        return {
          predictedSecondsToCritical: null,
          forecastConfidence,
          forecastSlope: roundedSlope,
          forecastActive: false,
          selectedTier: 'NONE',
          historyDurationSec: Math.round(historyDurationSec * 10) / 10,
          sampleCount,
          recentHistory
        };
      }

      // Case 3: Meaningful negative slope -> compute time to target threshold
      const timeToCritical = (boundedChI - targetThreshold) / Math.abs(slope);
      const roundedTimeToCritical = Math.round(timeToCritical);

      // Check if forecast exceeds maximum horizon
      const isWithinHorizon = roundedTimeToCritical <= FORECAST_INTERVENTION_POLICY.maxForecastHorizonSec;
      const hasSufficientConfidence = forecastConfidence >= FORECAST_INTERVENTION_POLICY.minConfidence;
      const forecastActive = isWithinHorizon && hasSufficientConfidence;

      // Select intervention tier based on time remaining
      let selectedTier: ForecastTier = 'NONE';
      if (forecastActive) {
        if (roundedTimeToCritical <= FORECAST_INTERVENTION_POLICY.tier3_max_seconds) {
          // If boundedChI > 0.30, TIER_3 is only allowed when forecast to true 0.30 is <= 60s
          const timeToTrueCritical = (boundedChI - FORECAST_INTERVENTION_POLICY.criticalThreshold) / Math.abs(slope);
          if (boundedChI > FORECAST_INTERVENTION_POLICY.criticalThreshold && timeToTrueCritical > FORECAST_INTERVENTION_POLICY.tier3_max_seconds) {
            selectedTier = 'TIER_2_HAPTIC';
          } else {
            selectedTier = 'TIER_3_ACOUSTIC_EMERGENCY';
          }
        } else if (roundedTimeToCritical <= FORECAST_INTERVENTION_POLICY.tier1_min_seconds) {
          selectedTier = 'TIER_2_HAPTIC';
        } else {
          selectedTier = 'TIER_1_VISUAL';
        }
      }

      return {
        predictedSecondsToCritical: roundedTimeToCritical,
        forecastConfidence,
        forecastSlope: roundedSlope,
        forecastActive,
        selectedTier,
        historyDurationSec: Math.round(historyDurationSec * 10) / 10,
        sampleCount,
        recentHistory
      };
    } catch (err: any) {
      console.warn(`[ForecastEngine] Non-fatal forecast evaluation error for ${vehicleId}: ${err?.message}`);
      return safeFallback;
    }
  }

  /**
   * Helper to downsample a large buffer to a fixed number of evenly spaced points for sparklines.
   */
  private static downsampleHistory(buffer: CHISample[], maxPoints: number): CHISample[] {
    if (buffer.length <= maxPoints) {
      return [...buffer];
    }
    const step = (buffer.length - 1) / (maxPoints - 1);
    const result: CHISample[] = [];
    for (let i = 0; i < maxPoints; i++) {
      const idx = Math.round(i * step);
      result.push(buffer[idx]);
    }
    return result;
  }
}
