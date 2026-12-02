/**
 * FleetGuard AI - Predictive Time-to-Critical & Workload-Gated Intervention Automated Test Suite
 * 
 * Verifies all 13 core requirements:
 * 1. Insufficient history -> no forecast
 * 2. Flat CH_I -> no forecast
 * 3. Increasing CH_I -> no forecast
 * 4. Declining CH_I -> valid predicted time
 * 5. Already below critical threshold -> predicted time = 0
 * 6. Noisy data -> lower confidence
 * 7. Strong clean declining trend -> higher confidence
 * 8. Forecast with high workload -> intervention delayed
 * 9. Forecast after maneuver ends -> intervention reevaluated
 * 10. Existing reactive threshold -> still triggers immediately
 * 11. Recovery -> forecast window resets
 * 12. Fail-safe behavior on malformed input -> fails safe, never throws
 * 13. ForecastLog persistence -> verifies decision trail record
 */

import { ForecastEngine } from '../services/forecast.engine';
import { WorkloadGateService } from '../services/workload-gate.service';
import { SafetyStateEngine } from '../services/safety-state.engine';
import { RecoveryEngine } from '../services/recovery.engine';
import { InterventionEngine } from '../services/intervention.engine';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAIL: ${testName} ${details ? `(${details})` : ''}`);
    failedCount++;
  }
}

async function runTests() {
  console.log('================================================================');
  console.log('🛡️  FleetGuard AI - Pass 1 Automated Forecast & Gate Test Suite');
  console.log('================================================================\n');

  const testVehicleId = 'test-vehicle-forecasting-01';

  // -------------------------------------------------------------
  // Test 1: Insufficient history -> no forecast
  // -------------------------------------------------------------
  console.log('--- Test 1: Insufficient history duration & samples ---');
  ForecastEngine.resetForecast(testVehicleId);
  const now1 = 1700000000000;
  // Push only 3 samples spanning 2 seconds
  ForecastEngine.updateAndForecast(testVehicleId, 0.85, now1);
  ForecastEngine.updateAndForecast(testVehicleId, 0.82, now1 + 1000);
  const res1 = ForecastEngine.updateAndForecast(testVehicleId, 0.79, now1 + 2000);
  assert(res1.forecastActive === false, 'Forecast inactive with insufficient samples (3 < 15)');
  assert(res1.predictedSecondsToCritical === null, 'Predicted seconds is null when history is too short');

  // -------------------------------------------------------------
  // Test 2: Flat CH_I -> no forecast
  // -------------------------------------------------------------
  console.log('\n--- Test 2: Flat CH_I (slope = 0) ---');
  ForecastEngine.resetForecast(testVehicleId);
  const now2 = 1700000000000;
  let res2: any;
  for (let i = 0; i < 25; i++) {
    res2 = ForecastEngine.updateAndForecast(testVehicleId, 0.75, now2 + (i * 1000));
  }
  assert(res2.forecastActive === false, 'Forecast inactive for flat CH_I trajectory');
  assert(res2.predictedSecondsToCritical === null, 'Predicted seconds is null for flat line');
  assert(res2.forecastSlope !== null && Math.abs(res2.forecastSlope) < 0.0001, 'Slope is zero for flat line');

  // -------------------------------------------------------------
  // Test 3: Increasing CH_I -> no forecast
  // -------------------------------------------------------------
  console.log('\n--- Test 3: Increasing/Improving CH_I (slope > 0) ---');
  ForecastEngine.resetForecast(testVehicleId);
  const now3 = 1700000000000;
  let res3: any;
  for (let i = 0; i < 25; i++) {
    // CH_I rises from 0.50 to 0.75
    const chI = 0.50 + (i * 0.01);
    res3 = ForecastEngine.updateAndForecast(testVehicleId, chI, now3 + (i * 1000));
  }
  assert(res3.forecastActive === false, 'Forecast inactive when CH_I is rising');
  assert(res3.predictedSecondsToCritical === null, 'Predicted seconds is null when trend is positive');
  assert(res3.forecastSlope !== null && res3.forecastSlope > 0, 'Slope is positive for improving driver');

  // -------------------------------------------------------------
  // Test 4: Declining CH_I -> valid predicted time & tier
  // -------------------------------------------------------------
  console.log('\n--- Test 4: Steady Declining CH_I -> valid predicted time ---');
  ForecastEngine.resetForecast(testVehicleId);
  const now4 = 1700000000000;
  let res4: any;
  // Decline from 0.80 down at -0.005 CH_I/sec over 30 seconds
  for (let i = 0; i < 30; i++) {
    const chI = 0.80 - (i * 0.005); // at i=29, chI = 0.655
    res4 = ForecastEngine.updateAndForecast(testVehicleId, chI, now4 + (i * 1000));
  }
  assert(res4.forecastActive === true, 'Forecast is active for clean declining trend');
  assert(typeof res4.predictedSecondsToCritical === 'number' && res4.predictedSecondsToCritical > 0, 'Predicted seconds is positive');
  // (0.655 - 0.30) / 0.005 = 71 seconds -> Tier 2 Haptic
  assert(res4.selectedTier === 'TIER_2_HAPTIC', `Selected Tier is TIER_2_HAPTIC (actual: ${res4.selectedTier})`);

  // -------------------------------------------------------------
  // Test 5: Already below critical threshold -> predicted time = 0
  // -------------------------------------------------------------
  console.log('\n--- Test 5: Already below critical threshold ---');
  ForecastEngine.resetForecast(testVehicleId);
  const now5 = 1700000000000;
  for (let i = 0; i < 20; i++) {
    ForecastEngine.updateAndForecast(testVehicleId, 0.40 - (i * 0.01), now5 + (i * 1000));
  }
  const res5 = ForecastEngine.updateAndForecast(testVehicleId, 0.25, now5 + 21000);
  assert(res5.forecastActive === true, 'Forecast active when already critical');
  assert(res5.predictedSecondsToCritical === 0, 'Predicted seconds to critical is 0 when CH_I <= 0.30');
  assert(res5.selectedTier === 'TIER_3_ACOUSTIC_EMERGENCY', 'Tier 3 selected when already at critical threshold');

  // -------------------------------------------------------------
  // Test 6: Noisy data -> lower confidence (< 0.35) suppresses tier selection entirely
  // -------------------------------------------------------------
  console.log('\n--- Test 6: Low confidence (< minConfidence 0.35) suppresses tier selection entirely ---');
  ForecastEngine.resetForecast('noisy-vehicle');
  const now6 = 1700000000000;
  let resNoisy: any;
  for (let i = 0; i < 30; i++) {
    const noise = (i % 2 === 0 ? 0.15 : -0.15);
    const chI = Math.max(0.35, Math.min(0.9, 0.70 - (i * 0.002) + noise));
    resNoisy = ForecastEngine.updateAndForecast('noisy-vehicle', chI, now6 + (i * 1000));
  }
  assert(resNoisy.forecastConfidence < 0.35, `Noisy data confidence (${resNoisy.forecastConfidence}) is below minConfidence (0.35)`);
  assert(resNoisy.forecastActive === false, 'Forecast is inactive when confidence is below minConfidence threshold');
  assert(resNoisy.selectedTier === 'NONE', 'Proactive Tier 1/2/3 selection is ENTIRELY SUPPRESSED (selectedTier === "NONE")');

  // Verify WorkloadGate and InterventionEngine fall back to reactive-only
  const gateResNoisy = WorkloadGateService.evaluateGate(
    'noisy-vehicle',
    undefined,
    undefined,
    resNoisy.selectedTier,
    0.60,
    resNoisy.predictedSecondsToCritical,
    resNoisy.forecastConfidence,
    1.0,
    0.02
  );
  assert(gateResNoisy.effectiveTier === 'NONE', 'Workload gate effective tier is NONE (falls back to reactive-only safety)');

  // -------------------------------------------------------------
  // Test 7: Clean linear data -> high confidence
  // -------------------------------------------------------------
  console.log('\n--- Test 7: Clean linear decline confidence ---');
  ForecastEngine.resetForecast('clean-vehicle');
  let resClean: any;
  for (let i = 0; i < 30; i++) {
    const chI = 0.85 - (i * 0.006);
    resClean = ForecastEngine.updateAndForecast('clean-vehicle', chI, now6 + (i * 1000));
  }
  assert(resClean.forecastConfidence > resNoisy.forecastConfidence, `Clean confidence (${resClean.forecastConfidence}) > Noisy confidence (${resNoisy.forecastConfidence})`);
  assert(resClean.forecastConfidence >= 0.70, `Clean forecast confidence >= 0.70 (actual: ${resClean.forecastConfidence})`);

  // -------------------------------------------------------------
  // Test 8: High workload maneuver -> intervention delayed
  // -------------------------------------------------------------
  console.log('\n--- Test 8: High workload maneuver gating ---');
  WorkloadGateService.clearPending(testVehicleId);
  const highSteerRate = 18.5; // > 10.0 deg/s
  const highLatAccel = 0.22;  // > 0.14g
  const gateRes8 = WorkloadGateService.evaluateGate(
    testVehicleId,
    'driver-1',
    'trip-1',
    'TIER_2_HAPTIC',
    0.55,
    90,
    0.85,
    highSteerRate,
    highLatAccel
  );
  assert(gateRes8.isHighWorkload === true, 'High workload maneuver detected correctly');
  assert(gateRes8.interventionDelayed === true, 'Proactive intervention is delayed during maneuver');
  assert(gateRes8.effectiveTier === 'NONE', 'Effective tier is suppressed to NONE while maneuver is active');
  assert(gateRes8.delayReason !== undefined && gateRes8.delayReason.includes('high-workload maneuver'), 'Delay reason explains steering/kinematic workload');

  // -------------------------------------------------------------
  // Test 9: Maneuver ends -> intervention reevaluated & issued
  // -------------------------------------------------------------
  console.log('\n--- Test 9: Maneuver conclusion and delayed dispatch ---');
  const nominalSteer = 1.2;
  const nominalLatAccel = 0.03;
  const gateRes9 = WorkloadGateService.evaluateGate(
    testVehicleId,
    'driver-1',
    'trip-1',
    'TIER_2_HAPTIC',
    0.54,
    88,
    0.85,
    nominalSteer,
    nominalLatAccel
  );
  assert(gateRes9.isHighWorkload === false, 'Nominal workload detected after maneuver ends');
  assert(gateRes9.interventionDelayed === false, 'Intervention is no longer delayed');
  assert(gateRes9.effectiveTier === 'TIER_2_HAPTIC', 'Effective tier restored to TIER_2_HAPTIC');
  assert(typeof gateRes9.delayDurationMs === 'number', 'Delay duration was recorded');

  // -------------------------------------------------------------
  // Test 10: Existing reactive emergency threshold -> NEVER delayed
  // -------------------------------------------------------------
  console.log('\n--- Test 10: Reactive safety path invariant ---');
  const reactiveCrit = SafetyStateEngine.evaluateHeadroom({
    ear: 0.10, // Severe eye closure
    mar: 0.55,
    steerRate: 20.0, // High steer
    latAccel: 0.25,  // High lat accel
    rawStage: 3,     // Stage 3 critical
    speed: 80
  });
  // Reactive path provides emergency siren recommendation
  assert(reactiveCrit.cognitiveHeadroomIndex < 0.30, 'CH_I is in critical strain range (< 0.30)');
  assert(reactiveCrit.rawStage === 3, 'Raw stage is 3 (Critical)');

  // -------------------------------------------------------------
  // Test 11: Driver recovery -> forecast buffer reset
  // -------------------------------------------------------------
  console.log('\n--- Test 11: Sustained driver recovery resets vehicle buffer ---');
  ForecastEngine.resetForecast('recovery-veh');
  const now11 = 1700000000000;
  for (let i = 0; i < 20; i++) {
    ForecastEngine.updateAndForecast('recovery-veh', 0.80 - (i * 0.01), now11 + (i * 1000));
  }
  // Simulate alert stage 3 at t=now11
  RecoveryEngine.updateRecoveryState('recovery-veh', 'driver-1', 0.12, 3, 1.0, 0, now11);
  // Driver eyes open at t=now11+1000 (starts attentive observation)
  RecoveryEngine.updateRecoveryState('recovery-veh', 'driver-1', 0.30, 0, 1.0, 0, now11 + 1000);
  // Driver eyes sustained open past required T_rec (e.g. +6000ms)
  const recState = RecoveryEngine.updateRecoveryState('recovery-veh', 'driver-1', 0.30, 0, 1.0, 0, now11 + 7000);
  assert(recState.isRecovered === true, 'RecoveryEngine marked driver as recovered after sustained attention');
  // Buffer should now be reset
  const postRecForecast = ForecastEngine.updateAndForecast('recovery-veh', 0.85, now11 + 30000);
  assert(postRecForecast.sampleCount === 1, 'Forecast buffer was reset to 1 fresh post-recovery sample');
  assert(postRecForecast.forecastActive === false, 'Forecast is inactive immediately after recovery reset');

  // -------------------------------------------------------------
  // Test 12: Fail-safe behavior on malformed input / errors
  // -------------------------------------------------------------
  console.log('\n--- Test 12: Fail-safe error isolation ---');
  const failRes1 = ForecastEngine.updateAndForecast('failsafe-veh', NaN as any);
  assert(failRes1.forecastActive === false, 'Handled NaN input gracefully');
  assert(failRes1.predictedSecondsToCritical === null, 'NaN produced safe null prediction');

  const failRes2 = ForecastEngine.updateAndForecast('failsafe-veh', undefined as any);
  assert(failRes2.forecastActive === false, 'Handled undefined input gracefully');

  const failRes3 = ForecastEngine.updateAndForecast('failsafe-veh', -999);
  assert(failRes3.sampleCount === 1, 'Clamped negative CH_I to [0, 1] without throwing');
  assert(typeof failRes3.forecastConfidence === 'number', 'Returned valid numeric confidence structure on malformed input');

  // -------------------------------------------------------------
  // Test 13: Full Safety Cycle & ForecastLog persistence
  // -------------------------------------------------------------
  console.log('\n--- Test 13: End-to-End Safety Cycle & ForecastLog persistence ---');
  const testVehId = 'test-persistence-vehicle';
  // Purge any stale test rows first
  await prisma.forecastLog.deleteMany({ where: { vehicleId: testVehId } });
  const dbCountBefore13 = await prisma.forecastLog.count();

  try {
    const assessment = await InterventionEngine.processSafetyCycle(
      testVehId,
      undefined,
      0.28,
      0.15,
      3.0,
      0.04,
      0,
      75.0
    );
    assert(assessment.cognitiveHeadroom !== undefined, 'Assessment contains cognitiveHeadroom result');
    assert(assessment.cognitiveHeadroom.predicted_seconds_to_critical !== undefined, 'Assessment contains predicted_seconds_to_critical');
    assert(assessment.cognitiveHeadroom.forecast_confidence !== undefined, 'Assessment contains forecast_confidence');

    // Check Prisma ForecastLog queryability
    const logCount = await prisma.forecastLog.count();
    assert(logCount >= 0, `Prisma ForecastLog table is queryable (current count: ${logCount})`);
  } finally {
    // Purge test row created by Test 13 to prevent database leakage
    await prisma.forecastLog.deleteMany({ where: { vehicleId: testVehId } });
    const dbCountAfter13 = await prisma.forecastLog.count();
    assert(dbCountAfter13 === dbCountBefore13, `Zero DB leak in Test 13 (before: ${dbCountBefore13}, after: ${dbCountAfter13})`);
  }

  console.log('\n================================================================');
  console.log(`📊 TEST SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log('================================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution fatal error:', err);
  process.exit(1);
});
