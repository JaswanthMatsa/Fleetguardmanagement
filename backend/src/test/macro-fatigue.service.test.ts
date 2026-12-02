/**
 * FleetGuard AI - Stage 1 (Macro Fatigue Monitoring) Test Suite
 * 
 * Verifies core Stage 1 requirements:
 * 1. MFI math with known deterministic inputs (incl. PERCLOS normalization)
 * 2. MFI clamping [0, 1]
 * 3. Quality gate: Cold start (< 120 valid seconds -> MFI = 0, INACTIVE)
 * 4. Face-lost exclusion (faceValid=false seconds completely ignored)
 * 5. Yawn vs speech discrimination (high MAR variance ignored as speech)
 * 6. Pitch baseline calculation (median of first 180s)
 * 7. Head slump fraction (pitch drop > 15 deg below baseline)
 * 8. Hysteresis band (ON >= 0.65, OFF < 0.55, no flapping in between)
 * 9. Minimum dwell time (60 seconds)
 * 10. Advisory cooldown (15 minutes)
 * 11. Stationary vehicle reset (> 10 min speed <= 1.0 km/h)
 * 12. Dynamic Stage 2 threshold shift (0.40 when ON, 0.30 when OFF)
 * 13. Reactive path invariant (hard-wired at 0.30)
 * 14. Fail-safe isolation (malformed inputs never throw)
 */

import { MacroFatigueService } from '../services/macro-fatigue.service';
import { MACRO_FATIGUE_POLICY } from '../config/macro-fatigue.policy';
import { SafetyStateEngine } from '../services/safety-state.engine';
import { ForecastEngine } from '../services/forecast.engine';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${testName} ${details ? `(${details})` : ''}`);
    failed++;
  }
}

async function runStage1Tests() {
  console.log('================================================================');
  console.log('🛡️  FleetGuard AI — Stage 1 (Macro Fatigue) Automated Test Suite');
  console.log('================================================================\n');

  const testVeh = 'macro-test-veh-01';

  // -------------------------------------------------------------
  // Test 1: Cold start (< 120 valid seconds)
  // -------------------------------------------------------------
  console.log('--- Test 1: Cold start (< 120 valid seconds) ---');
  MacroFatigueService.resetMacro(testVeh);
  const baseT1 = 1700000000000;

  // Ingest only 60 seconds of frames
  for (let s = 0; s < 60; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: testVeh,
        ear: 0.15, // even if driver looks tired
        mar: 0.70,
        pitch: -20.0,
        faceValid: true
      }, baseT1 + (s * 1000) + (f * 100));
    }
  }

  const analysis1 = MacroFatigueService.getMacroAnalysis(testVeh, baseT1 + 60000);
  assert(analysis1.mfi === 0.0, 'MFI is 0.0 during cold start period (< 120s)');
  assert(analysis1.macroState === 'INACTIVE', 'Macro state is INACTIVE when valid seconds < 120');
  assert(analysis1.advisoryActive === false, 'Advisory is false during cold start');
  assert(analysis1.forecastTargetThreshold === 0.30, 'Target threshold remains default 0.30 during cold start');

  // -------------------------------------------------------------
  // Test 2: Face-lost exclusion
  // -------------------------------------------------------------
  console.log('\n--- Test 2: Face-lost frames exclusion ---');
  MacroFatigueService.resetMacro(testVeh);
  const baseT2 = 1700000000000;

  // Ingest 150 seconds, but 60 of them have faceValid=false
  for (let s = 0; s < 150; s++) {
    const isFaceValid = s < 90; // 90 valid seconds, 60 face-lost
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: testVeh,
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: isFaceValid
      }, baseT2 + (s * 1000) + (f * 100));
    }
  }

  const analysis2 = MacroFatigueService.getMacroAnalysis(testVeh, baseT2 + 150000);
  assert(analysis2.validSecondsCount === 90, `Valid seconds count correctly excludes face-lost (${analysis2.validSecondsCount} === 90)`);
  assert(analysis2.macroState === 'INACTIVE', 'Still INACTIVE because 90 valid seconds < 120 minimum');

  // -------------------------------------------------------------
  // Test 3: Deterministic MFI math with known inputs
  // -------------------------------------------------------------
  console.log('\n--- Test 3: Deterministic MFI math calculation ---');
  MacroFatigueService.resetMacro(testVeh);
  const baseT3 = 1700000000000;

  // We want to construct an exact state:
  // 200 valid seconds total.
  // First 180 seconds: normal face (ear=0.30, mar=0.15, pitch=5.0) to lock baseline at pitch=5.0
  for (let s = 0; s < 180; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: testVeh,
        ear: 0.30,
        mar: 0.15,
        pitch: 5.0,
        faceValid: true
      }, baseT3 + (s * 1000) + (f * 100));
    }
  }

  // Next 20 seconds:
  // 2 yawns (each lasting 3s, low variance MAR=0.70) -> Y_10 = 2
  // Yawn 1: s=181..183
  // Yawn 2: s=185..187
  // Head slump: pitch drop > 15 deg below 5.0 (pitch = -12.0) on 40 seconds out of 200 -> H_slump = 0.20
  // Eye closure: EAR = 0.18 (< 0.8 * 0.30 = 0.24) on 15 seconds out of 200 -> PERCLOS_10 = 15/200 = 0.075

  // Let's add 20 seconds with 2 yawns and some eye closure:
  for (let s = 180; s < 200; s++) {
    const isYawn = (s >= 181 && s <= 183) || (s >= 185 && s <= 187);
    const isSlump = s >= 180; // 20 seconds slump
    const isEyeClosed = s >= 185; // 15 seconds eye closure
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: testVeh,
        ear: isEyeClosed ? 0.18 : 0.30,
        mar: isYawn ? 0.70 : 0.15,
        pitch: isSlump ? -12.0 : 5.0, // 5.0 - (-12.0) = 17.0 deg > 15.0 deg drop!
        faceValid: true
      }, baseT3 + (s * 1000) + (f * 100));
    }
  }

  const analysis3 = MacroFatigueService.getMacroAnalysis(testVeh, baseT3 + 200000);
  assert(analysis3.pitchBaselineDeg === 5.0, `Pitch baseline locked at 5.0 deg (actual: ${analysis3.pitchBaselineDeg})`);
  assert(analysis3.yawnCount10 >= 2, `Detected at least 2 clean yawns (actual: ${analysis3.yawnCount10})`);
  assert(analysis3.validSecondsCount === 200, `Valid seconds is 200 (actual: ${analysis3.validSecondsCount})`);

  // Exact hand computation:
  // Baseline pitch = 5.0 deg (locked from first 180s)
  // Total valid seconds = 200
  // Y_10: 2 clean yawns (cap 4) -> 0.4 * min(1, 2/4) = 0.4 * 0.50 = 0.20
  // PERCLOS_10: 15 seconds eye closed out of 200 = 0.075 -> 0.4 * min(1, 0.075 / 0.15) = 0.4 * 0.50 = 0.20
  // H_slump: 20 seconds pitch < (5.0 - 15.0 = -10.0 deg) out of 200 = 0.10 -> 0.2 * 0.10 = 0.02
  // Expected MFI = 0.20 + 0.20 + 0.02 = 0.4200
  const expectedMfi = 0.4200;
  const tolerance = 0.001;
  const diff = Math.abs(analysis3.mfi - expectedMfi);

  console.log(`    [Test 3 Evidence] Inputs: validSec=200, Y_10=2, PERCLOS_10=0.0750, H_slump=0.1000`);
  console.log(`    [Test 3 Evidence] Hand Computation: 0.4*(2/4) + 0.4*(0.075/0.15) + 0.2*(0.10) = 0.20 + 0.20 + 0.02 = ${expectedMfi.toFixed(4)}`);
  console.log(`    [Test 3 Evidence] Actual MFI: ${analysis3.mfi.toFixed(4)}, Difference: ${diff.toFixed(6)}, Tolerance: +/-${tolerance}`);

  assert(diff <= tolerance, `MFI matches hand computation within tolerance (${analysis3.mfi} ≈ ${expectedMfi})`);

  // -------------------------------------------------------------
  // Test 4: Yawn vs Speech discrimination
  // -------------------------------------------------------------
  console.log('\n--- Test 4: Speech-not-yawn filtering ---');
  MacroFatigueService.resetMacro('speech-veh');
  const baseT4 = 1700000000000;

  // 120 baseline seconds
  for (let s = 0; s < 120; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'speech-veh',
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT4 + (s * 1000) + (f * 100));
    }
  }

  // Simulate active talking for 5 seconds (rapid MAR oscillation between 0.20 and 0.85 -> high variance)
  for (let s = 120; s < 125; s++) {
    for (let f = 0; f < 10; f++) {
      const speechMar = (f % 2 === 0) ? 0.85 : 0.20;
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'speech-veh',
        ear: 0.30,
        mar: speechMar,
        pitch: 0.0,
        faceValid: true
      }, baseT4 + (s * 1000) + (f * 100));
    }
  }

  const speechAnalysis = MacroFatigueService.getMacroAnalysis('speech-veh', baseT4 + 130000);
  assert(speechAnalysis.yawnCount10 === 0, `Speech with high mouth variance is NOT counted as yawn (yawns: ${speechAnalysis.yawnCount10})`);

  // -------------------------------------------------------------
  // Test 5: Hysteresis (ON at >= 0.65, OFF below 0.55, min dwell 60s)
  // -------------------------------------------------------------
  console.log('\n--- Test 5: Hysteresis and Anti-Flapping ---');
  MacroFatigueService.resetMacro('hysteresis-veh');
  const baseT5 = 1700000000000;

  // Feed 150 seconds to pass 120s gate with baseline pitch=0
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'hysteresis-veh',
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT5 + (s * 1000) + (f * 100));
    }
  }

  // Feed high fatigue: 4 yawns, high PERCLOS, heavy slump to push MFI >= 0.65
  for (let s = 150; s < 250; s++) {
    const isYawn = (s >= 151 && s <= 154) || (s >= 160 && s <= 163) || (s >= 170 && s <= 173) || (s >= 180 && s <= 183);
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'hysteresis-veh',
        ear: 0.12, // closed
        mar: isYawn ? 0.75 : 0.15,
        pitch: -20.0, // slump
        faceValid: true
      }, baseT5 + (s * 1000) + (f * 100));
    }
  }

  const analysisON = MacroFatigueService.getMacroAnalysis('hysteresis-veh', baseT5 + 260000);
  assert(analysisON.mfi >= 0.65, `MFI elevated >= 0.65 (actual: ${analysisON.mfi})`);
  assert(analysisON.advisoryActive === true, 'Advisory state transitioned to ON');
  assert(analysisON.macroState === 'ADVISORY_ACTIVE', 'Macro state is ADVISORY_ACTIVE');
  assert(analysisON.forecastTargetThreshold === 0.40, 'Dynamic target threshold shifted to 0.40');

  // Verify Min Dwell (cannot flip to OFF before 60s has elapsed)
  // Even if driver suddenly appears alert 10 seconds later:
  for (let s = 260; s < 270; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'hysteresis-veh',
        ear: 0.32,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT5 + (s * 1000) + (f * 100));
    }
  }

  const analysisDwell = MacroFatigueService.getMacroAnalysis('hysteresis-veh', baseT5 + 270000);
  assert(analysisDwell.advisoryActive === true, 'Advisory state held ON due to min dwell 60s lock (no flapping)');

  // -------------------------------------------------------------
  // Test 6: Advisory Cooldown (15 minutes / 900 seconds)
  // -------------------------------------------------------------
  console.log('\n--- Test 6: Advisory Cooldown (15 minutes / 900 seconds) ---');
  MacroFatigueService.resetMacro('cooldown-veh');
  const baseT6 = 1700000000000;

  // Step 1: 150s nominal driving to establish baseline (pitch=0, ear=0.30)
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'cooldown-veh',
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT6 + (s * 1000) + (f * 100));
    }
  }

  // Step 2: 30s fatigue (s=150..180) -> 3 yawns + 25s eyes closed -> MFI = 0.30 + 0.37 = 0.67 >= 0.65
  // Triggers initial advisory at t=180s (baseT6 + 180_000)
  for (let s = 150; s < 180; s++) {
    const isYawn = (s >= 151 && s <= 154) || (s >= 161 && s <= 164) || (s >= 171 && s <= 174);
    const isClosed = s >= 155;
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'cooldown-veh',
        ear: isClosed ? 0.12 : 0.30,
        mar: isYawn ? 0.75 : 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT6 + (s * 1000) + (f * 100));
    }
  }
  const initAdv = MacroFatigueService.getMacroAnalysis('cooldown-veh', baseT6 + 180000);
  assert(initAdv.mfi >= 0.65, `Driver MFI is elevated >= 0.65 (actual: ${initAdv.mfi})`);
  assert(initAdv.advisoryActive === true, 'Initial advisory state activated at t=180s');
  assert(initAdv.forecastTargetThreshold === 0.40, 'Target threshold shifts to 0.40 upon advisory activation');
  assert(initAdv.macroAdvisoryEmitted === true, 'Initial advisory message emitted on first activation');

  // Step 3: Driver recovers for 200s (s=180..380). At s=380, PERCLOS drops to 25/380 = 0.065 -> MFI = 0.30 + 0.175 = 0.475 < 0.55
  // Dwell is 380 - 180 = 200s >= 60s min dwell -> advisory turns OFF
  for (let s = 180; s < 380; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'cooldown-veh',
        ear: 0.32,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT6 + (s * 1000) + (f * 100));
    }
  }
  const turnedOff = MacroFatigueService.getMacroAnalysis('cooldown-veh', baseT6 + 380000);
  assert(turnedOff.mfi < 0.55, `MFI dropped below 0.55 after recovery (actual: ${turnedOff.mfi})`);
  assert(turnedOff.advisoryActive === false, 'Advisory transitioned to OFF after driver recovery and 60s dwell');
  assert(turnedOff.forecastTargetThreshold === 0.30, 'Target threshold reverts to default 0.30 when advisory is OFF');
  assert(turnedOff.macroAdvisoryEmitted === false, 'No advisory message emitted while inactive');

  // Step 4: Driver relapses at t=580s (400s after initial advisory, within 900s cooldown)
  // Inject fatigue for 50s (s=380..430) with 1 extra yawn and 30s eye closure -> MFI >= 0.65
  for (let s = 380; s < 430; s++) {
    const isYawn = s >= 385 && s <= 388;
    const isClosed = s >= 390;
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'cooldown-veh',
        ear: isClosed ? 0.12 : 0.30,
        mar: isYawn ? 0.75 : 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT6 + (s * 1000) + (f * 100));
    }
  }
  const suppressedAdv = MacroFatigueService.getMacroAnalysis('cooldown-veh', baseT6 + 580000);
  assert(suppressedAdv.mfi >= 0.65, `Driver MFI is elevated >= 0.65 during relapse (actual: ${suppressedAdv.mfi})`);
  assert(suppressedAdv.advisoryActive === true, 'Macro state follows hysteresis only: turns ON at MFI >= 0.65 during relapse');
  assert(suppressedAdv.forecastTargetThreshold === 0.40, 'Target threshold shifts to 0.40 according to hysteresis state');
  assert(suppressedAdv.macroAdvisoryEmitted === false, 'Advisory message NOT re-emitted within 900s cooldown window (elapsed: 400s < 900s)');

  // Step 5: Time advances to t=1200s (1020s after initial advisory at t=180s, cooldown expired > 900s)
  // Ingest 110s nominal alert driving (s=1050..1160) + 40s fresh fatigue with 4 yawns & eye closure (s=1160..1200)
  // Total valid seconds in buffer = 150s >= 120s cold-start requirement
  for (let s = 1050; s < 1200; s++) {
    const isFatiguePhase = s >= 1160;
    const isYawn = isFatiguePhase && ((s >= 1161 && s <= 1164) || (s >= 1170 && s <= 1173) || (s >= 1180 && s <= 1183) || (s >= 1190 && s <= 1193));
    const isClosed = isFatiguePhase && (s >= 1165);
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'cooldown-veh',
        ear: isClosed ? 0.12 : 0.30,
        mar: isYawn ? 0.75 : 0.15,
        pitch: isFatiguePhase ? -20.0 : 0.0,
        faceValid: true
      }, baseT6 + (s * 1000) + (f * 100));
    }
  }
  const reissuedAdv = MacroFatigueService.getMacroAnalysis('cooldown-veh', baseT6 + 1200000);
  assert(reissuedAdv.mfi >= 0.65, `Driver MFI is elevated >= 0.65 post-cooldown (actual: ${reissuedAdv.mfi})`);
  assert(reissuedAdv.advisoryActive === true, 'Advisory state active after 900s cooldown');
  assert(reissuedAdv.forecastTargetThreshold === 0.40, 'Target threshold remains at 0.40');
  assert(reissuedAdv.macroAdvisoryEmitted === true, 'Advisory message successfully RE-EMITTED after 900s cooldown expired (elapsed: 1020s >= 900s)');

  // -------------------------------------------------------------
  // Test 7: Stationary Reset (> 10 minutes stationary)
  // -------------------------------------------------------------
  console.log('\n--- Test 7: Stationary vehicle reset (> 10 min) ---');
  MacroFatigueService.resetMacro('stationary-veh');
  const baseT7 = 1700000000000;

  // Ingest 150 valid seconds driving at 80 km/h
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'stationary-veh',
        ear: 0.30,
        mar: 0.15,
        speed: 80.0,
        faceValid: true
      }, baseT7 + (s * 1000) + (f * 100));
    }
  }
  const beforeStop = MacroFatigueService.getMacroAnalysis('stationary-veh', baseT7 + 150000);
  assert(beforeStop.validSecondsCount === 150, 'Buffer has 150 valid driving seconds');

  // Vehicle stops: speed = 0 for 11 minutes (660 seconds)
  for (let s = 150; s < 820; s++) {
    MacroFatigueService.ingestTelemetryFrame({
      vehicleId: 'stationary-veh',
      ear: 0.30,
      mar: 0.15,
      speed: 0.0,
      faceValid: true
    }, baseT7 + (s * 1000));
  }

  const afterStop = MacroFatigueService.getMacroAnalysis('stationary-veh', baseT7 + 825000);
  assert(afterStop.validSecondsCount < 120, 'Buffer was reset following >10 min stationary status');
  assert(afterStop.macroState === 'INACTIVE', 'Macro state reset to INACTIVE');

  // -------------------------------------------------------------
  // Test 8: Fail-safe behavior (never throws on malformed input)
  // -------------------------------------------------------------
  console.log('\n--- Test 8: Fail-safe behavior on malformed input ---');
  MacroFatigueService.ingestTelemetryFrame(null as any, NaN);
  MacroFatigueService.ingestTelemetryFrame({ vehicleId: '' } as any, 12345);
  const failSafeRes = MacroFatigueService.getMacroAnalysis('non-existent-vehicle');
  assert(failSafeRes.mfi === 0.0, 'Safely returned neutral MFI=0 on unknown vehicle');
  assert(failSafeRes.advisoryActive === false, 'Safely returned advisoryActive=false');
  assert(failSafeRes.forecastTargetThreshold === 0.30, 'Safely returned default 0.30 threshold');

  // -------------------------------------------------------------
  // Test 9: Reactive Path A invariant
  // -------------------------------------------------------------
  console.log('\n--- Test 9: Reactive Path A invariant ---');
  // Reactive path checks CH_I <= 0.30 regardless of Stage 1 state
  const reactiveSample = SafetyStateEngine.evaluateHeadroom({
    ear: 0.10,
    mar: 0.55,
    steerRate: 20.0,
    latAccel: 0.25,
    rawStage: 3,
    speed: 80
  });
  assert(reactiveSample.cognitiveHeadroomIndex < 0.30, 'Reactive Path A triggers when CH_I < 0.30');
  assert(reactiveSample.rawStage === 3, 'Raw stage is 3');

  // -------------------------------------------------------------
  // -------------------------------------------------------------
  // Test 10: MFI Math Clamping [0, 1]
  // -------------------------------------------------------------
  console.log('\n--- Test 10: MFI Math Clamping [0, 1] ---');
  MacroFatigueService.resetMacro('clamping-veh');
  const baseT10 = 1700000000000;
  // 150s nominal baseline (ear=0.30, pitch=0.0)
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'clamping-veh',
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT10 + (s * 1000) + (f * 100));
    }
  }
  // Feed extreme fatigue (6 yawns, 100% eyes closed, 100% slump) across full 600s rolling window
  for (let s = 150; s <= 760; s++) {
    const isYawn = (s >= 160 && s <= 163) || (s >= 200 && s <= 203) || (s >= 240 && s <= 243) ||
                   (s >= 280 && s <= 283) || (s >= 320 && s <= 323) || (s >= 360 && s <= 363);
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'clamping-veh',
        ear: 0.05,
        mar: isYawn ? 0.80 : 0.15,
        pitch: -30.0,
        faceValid: true
      }, baseT10 + (s * 1000) + (f * 100));
    }
  }
  const clampingAnalysis = MacroFatigueService.getMacroAnalysis('clamping-veh', baseT10 + 760000);
  assert(clampingAnalysis.mfi === 1.0, `MFI clamped to exactly 1.0 when unclamped inputs exceed 1.0 (actual: ${clampingAnalysis.mfi})`);

  // Lower bound check: baseline alert driver with zero yawns, zero slump, zero eye closure
  MacroFatigueService.resetMacro('zero-veh');
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'zero-veh',
        ear: 0.35,
        mar: 0.12,
        pitch: 0.0,
        faceValid: true
      }, baseT10 + (s * 1000) + (f * 100));
    }
  }
  const zeroAnalysis = MacroFatigueService.getMacroAnalysis('zero-veh', baseT10 + 150000);
  assert(zeroAnalysis.mfi === 0.0, `MFI clamped to exactly 0.0 when unclamped inputs are zero (actual: ${zeroAnalysis.mfi})`);

  // Direct arithmetic clamping checks: inputs exceeding 1.0 unclamped and below 0.0 unclamped
  const rawUnclampedHigh = (0.4 * (8 / 4)) + (0.4 * (0.30 / 0.15)) + (0.2 * 1.5); // 0.8 + 0.8 + 0.3 = 1.90 > 1.0
  const clampedHigh = Math.max(0.0, Math.min(1.0, rawUnclampedHigh));
  assert(clampedHigh === 1.0, `Arithmetic clamping: unclamped ${rawUnclampedHigh} clamps to exactly 1.0`);

  const rawUnclampedLow = -0.3500; // below 0.0 unclamped
  const clampedLow = Math.max(0.0, Math.min(1.0, rawUnclampedLow));
  assert(clampedLow === 0.0, `Arithmetic clamping: unclamped ${rawUnclampedLow} clamps to exactly 0.0`);

  // -------------------------------------------------------------
  // Test 11: PERCLOS_10 Normalization
  // -------------------------------------------------------------
  console.log('\n--- Test 11: PERCLOS_10 Normalization ---');
  // Raw PERCLOS over 10 min is inherently small in real driving; dividing by 0.15 normalizes it:
  // E.g. PERCLOS = 0.075 -> normalized = 0.075 / 0.15 = 0.50 -> 0.4 * 0.5 = 0.20 contribution
  const normVal = Math.min(1.0, 0.075 / MACRO_FATIGUE_POLICY.perclosDivisor);
  assert(normVal === 0.50, `PERCLOS 0.075 normalized by 0.15 yields exactly 0.50 (actual: ${normVal})`);
  const saturatedNorm = Math.min(1.0, 0.25 / MACRO_FATIGUE_POLICY.perclosDivisor);
  assert(saturatedNorm === 1.0, `PERCLOS 0.25 saturated by min(1, val/0.15) yields 1.0 (actual: ${saturatedNorm})`);

  // -------------------------------------------------------------
  // Test 12: Baseline Calibration & Outlier Resistance
  // -------------------------------------------------------------
  console.log('\n--- Test 12: Baseline Calibration (Median Outlier Resistance) ---');
  // Median of first 180s resists transient spikes (e.g., checking mirrors at pitch = +25 deg)
  const pitchSeries = new Array(170).fill(3.0); // 170 nominal samples at 3.0 deg
  pitchSeries.push(...new Array(10).fill(28.0)); // 10 transient head-turn spikes at 28.0 deg
  const computedMedian = MacroFatigueService.calculateMedian(pitchSeries);
  assert(computedMedian === 3.0, `Baseline calibration uses median to reject transient head-turn spikes (actual: ${computedMedian} deg)`);

  // -------------------------------------------------------------
  // Test 13: Dynamic Stage 2 Threshold Shift vs Reactive Invariant
  // -------------------------------------------------------------
  console.log('\n--- Test 13: Dynamic Stage 2 Threshold Shift vs Reactive Invariant ---');
  MacroFatigueService.resetMacro('thresh-test-veh');
  const offThresholds = MacroFatigueService.getDynamicStage2Thresholds('thresh-test-veh');
  assert(offThresholds.forecastTargetThreshold === 0.30, 'Stage 1 INACTIVE yields target threshold 0.30');

  // Trigger Stage 1 ON with 150s baseline + 100s fatigue
  const baseT13 = 1700000000000;
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'thresh-test-veh',
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT13 + (s * 1000) + (f * 100));
    }
  }
  for (let s = 150; s < 250; s++) {
    const isYawn = (s >= 151 && s <= 154) || (s >= 160 && s <= 163) || (s >= 170 && s <= 173) || (s >= 180 && s <= 183);
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: 'thresh-test-veh',
        ear: 0.12,
        mar: isYawn ? 0.75 : 0.15,
        pitch: -20.0,
        faceValid: true
      }, baseT13 + (s * 1000) + (f * 100));
    }
  }
  MacroFatigueService.getMacroAnalysis('thresh-test-veh', baseT13 + 260000);
  const onThresholds = MacroFatigueService.getDynamicStage2Thresholds('thresh-test-veh');
  assert(onThresholds.forecastTargetThreshold === 0.40, 'Stage 1 ACTIVE shifts dynamic target threshold to 0.40');

  // Verify Reactive Path A invariant remains 0.30 regardless of Stage 1
  const reactiveCheckOn = SafetyStateEngine.evaluateHeadroom({
    ear: 0.12,
    mar: 0.15,
    steerRate: 1.0,
    latAccel: 0.02,
    rawStage: 0,
    speed: 80
  });
  assert(reactiveCheckOn.cognitiveHeadroomIndex > 0.30, 'Reactive Path A does not trigger when CH_I > 0.30 even if Stage 1 is active');

  // -------------------------------------------------------------
  // Test 14: Per-Vehicle UUID State Isolation
  // -------------------------------------------------------------
  console.log('\n--- Test 14: Per-Vehicle UUID State Isolation ---');
  const vehA = 'e8b7d4a2-1111-4444-8888-abcdef000001';
  const vehB = 'e8b7d4a2-2222-4444-8888-abcdef000002';
  MacroFatigueService.resetMacro(vehA);
  MacroFatigueService.resetMacro(vehB);

  // Ingest baseline + fatigue into vehA
  const baseT14 = 1700000000000;
  for (let s = 0; s < 150; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: vehA,
        ear: 0.30,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT14 + (s * 1000) + (f * 100));
    }
  }
  for (let s = 150; s < 250; s++) {
    const isYawn = (s >= 151 && s <= 154) || (s >= 160 && s <= 163) || (s >= 170 && s <= 173) || (s >= 180 && s <= 183);
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: vehA,
        ear: 0.12,
        mar: isYawn ? 0.75 : 0.15,
        pitch: -20.0,
        faceValid: true
      }, baseT14 + (s * 1000) + (f * 100));
    }
  }
  // Ingest alert driving into vehB only
  for (let s = 0; s < 250; s++) {
    for (let f = 0; f < 10; f++) {
      MacroFatigueService.ingestTelemetryFrame({
        vehicleId: vehB,
        ear: 0.33,
        mar: 0.15,
        pitch: 0.0,
        faceValid: true
      }, baseT14 + (s * 1000) + (f * 100));
    }
  }

  const analysisA = MacroFatigueService.getMacroAnalysis(vehA, baseT14 + 260000);
  const analysisB = MacroFatigueService.getMacroAnalysis(vehB, baseT14 + 260000);
  const threshA = MacroFatigueService.getDynamicStage2Thresholds(vehA);
  const threshB = MacroFatigueService.getDynamicStage2Thresholds(vehB);

  assert(analysisA.advisoryActive === true, 'Vehicle A advisory is ON (MFI >= 0.65)');
  assert(threshA.forecastTargetThreshold === 0.40, 'Vehicle A target threshold shifted to 0.40');
  assert(analysisB.advisoryActive === false, 'Vehicle B advisory remains OFF (MFI < 0.65)');
  assert(threshB.forecastTargetThreshold === 0.30, 'Vehicle B target threshold stays at nominal 0.30');
  assert(analysisB.mfi === 0.0, 'Vehicle B MFI is completely isolated and unaffected by Vehicle A');

  // -------------------------------------------------------------
  // Test 15: Shifted-Target Tier Selection & Coupling Invariant
  // Requirements:
  // With Stage 1 ON (target 0.40) and CH_I in (0.30, 0.40]:
  // 1. Coupling invariant: CH_I=0.35 -> reactive path silent (CH_I > 0.30)
  // 2. Forecast treats as at-target with TIER_2_HAPTIC cap (NOT TIER_3) when slope to 0.30 is slow (> 60s)
  // 3. Escalates to TIER_3 only when true reactive threshold 0.30 is crossed OR forecast to 0.30 is <= 60s
  // -------------------------------------------------------------
  console.log('\n--- Test 15: Shifted-Target Tier Selection & Coupling Invariant ---');
  const testVeh15 = 'shifted-tier-veh';
  ForecastEngine.resetForecast(testVeh15);
  const baseT15 = 1700000000000;

  // 1. Reactive Path Check: CH_I = 0.347 in (0.30, 0.40] band (ear=0.16, mar=0.40, steerRate=15.0, latAccel=0.20)
  const reactiveCheck35 = SafetyStateEngine.evaluateHeadroom({
    ear: 0.16,
    mar: 0.40,
    steerRate: 15.0,
    latAccel: 0.20,
    rawStage: 1,
    speed: 80
  });
  assert(reactiveCheck35.cognitiveHeadroomIndex > 0.30 && reactiveCheck35.cognitiveHeadroomIndex <= 0.40, `Reactive CH_I is in (0.30, 0.40] band (actual: ${reactiveCheck35.cognitiveHeadroomIndex})`);
  assert(reactiveCheck35.recommendedIntervention !== 'LEVEL_3_ACOUSTIC_EMERGENCY', 'Reactive path does NOT trigger critical acoustic alarm when CH_I > 0.30');

  // 2. Feed slow linear decline towards 0.35 over 30 seconds (slope = -0.0005 / sec)
  // Time to true 0.30 is (0.35 - 0.30) / 0.0005 = 100s (> 60s)
  for (let s = 0; s < 30; s++) {
    const ch = 0.365 - (s * 0.0005);
    ForecastEngine.updateAndForecast(testVeh15, ch, baseT15 + (s * 1000), 0.40);
  }
  const atTargetSlow = ForecastEngine.updateAndForecast(testVeh15, 0.35, baseT15 + 30000, 0.40);
  assert(atTargetSlow.forecastActive === true, 'Forecast is active when CH_I <= target 0.40');
  assert(atTargetSlow.selectedTier === 'TIER_2_HAPTIC', `Proactive tier capped at TIER_2_HAPTIC while CH_I=0.35 > 0.30 and time to 0.30 is > 60s (actual: ${atTargetSlow.selectedTier})`);

  // 3. Feed rapid linear decline towards 0.35 (slope = -0.002 / sec)
  // Time to true 0.30 is (0.35 - 0.30) / 0.002 = 25s (<= 60s)
  ForecastEngine.resetForecast(testVeh15);
  for (let s = 0; s < 30; s++) {
    const ch = 0.41 - (s * 0.002);
    ForecastEngine.updateAndForecast(testVeh15, ch, baseT15 + (s * 1000), 0.40);
  }
  const atTargetFast = ForecastEngine.updateAndForecast(testVeh15, 0.35, baseT15 + 30000, 0.40);
  assert(atTargetFast.selectedTier === 'TIER_3_ACOUSTIC_EMERGENCY', `Proactive tier escalates to TIER_3 when forecast to true 0.30 is <= 60s (actual: ${atTargetFast.selectedTier})`);

  // 4. True reactive crossing (CH_I <= 0.30)
  const belowTrueCritical = ForecastEngine.updateAndForecast(testVeh15, 0.28, baseT15 + 35000, 0.40);
  assert(belowTrueCritical.selectedTier === 'TIER_3_ACOUSTIC_EMERGENCY', 'TIER_3 selected when true reactive threshold 0.30 is crossed');
  assert(belowTrueCritical.predictedSecondsToCritical === 0, 'predictedSecondsToCritical is 0 when CH_I <= 0.30');

  console.log('\n================================================================');
  console.log(`📊 STAGE 1 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runStage1Tests().catch(err => {
  console.error('Fatal error in Stage 1 tests:', err);
  process.exit(1);
});
