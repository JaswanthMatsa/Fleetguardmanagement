/**
 * FleetGuard AI — Closed-Loop Safety Cycle Latency Benchmark (N=1000 Cycles)
 * 
 * Measures two execution regimes with nanosecond resolution (process.hrtime.bigint()):
 * 1. Core In-Memory Safety Engine (SafetyStateEngine + ForecastEngine + MacroFatigue + WorkloadGate)
 * 2. Full End-to-End Safety Cycle (including FastAPI Python ML HTTP call + SQLite persistence)
 */

import { InterventionEngine } from '../services/intervention.engine';
import { SafetyStateEngine } from '../services/safety-state.engine';
import { MacroFatigueService } from '../services/macro-fatigue.service';
import { ForecastEngine } from '../services/forecast.engine';
import { WorkloadGateService } from '../services/workload-gate.service';
import { RecoveryEngine } from '../services/recovery.engine';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function getStats(latenciesNs: bigint[]) {
  const latenciesMs = latenciesNs.map(ns => Number(ns) / 1_000_000).sort((a, b) => a - b);
  const N = latenciesMs.length;
  return {
    min: latenciesMs[0],
    p50: latenciesMs[Math.floor(0.50 * N)],
    mean: latenciesMs.reduce((a, b) => a + b, 0) / N,
    p95: latenciesMs[Math.floor(0.95 * N)],
    p99: latenciesMs[Math.floor(0.99 * N)],
    max: latenciesMs[N - 1]
  };
}

async function runBenchmark() {
  const testVehicleId = 'latency-benchmark-vehicle';
  const N = 1000;

  // Clean state
  ForecastEngine.resetForecast(testVehicleId);
  WorkloadGateService.clearPending(testVehicleId);
  RecoveryEngine.resetRecoveryState(testVehicleId);
  MacroFatigueService.resetMacro(testVehicleId);

  // 1. BENCHMARK: Core In-Memory Algorithmic Path (No Network / DB IO)
  const coreLatenciesNs: bigint[] = [];
  for (let i = 0; i < N; i++) {
    const ear = 0.28 + Math.sin(i * 0.1) * 0.05;
    const mar = 0.15 + Math.cos(i * 0.1) * 0.05;
    const steer = 1.5 + Math.sin(i * 0.2) * 2.0;
    const lat = 0.04 + Math.cos(i * 0.15) * 0.02;
    const ts = 1700000000000 + (i * 100);

    const start = process.hrtime.bigint();
    // (a) Macro ingestion
    MacroFatigueService.ingestTelemetryFrame({
      vehicleId: testVehicleId,
      ear,
      mar,
      speed: 75.0
    }, ts);
    const macroThresh = MacroFatigueService.getDynamicStage2Thresholds(testVehicleId);

    // (b) Reactive Path A headroom evaluation
    const headroom = SafetyStateEngine.evaluateHeadroom({
      ear,
      mar,
      steerRate: steer,
      latAccel: lat,
      rawStage: 0,
      speed: 75.0
    });

    // (c) Predictive Path B forecasting
    const forecast = ForecastEngine.updateAndForecast(
      testVehicleId,
      headroom.cognitiveHeadroomIndex,
      ts,
      macroThresh.forecastTargetThreshold
    );

    // (d) Kinematic workload gate
    WorkloadGateService.evaluateGate(
      testVehicleId,
      undefined,
      undefined,
      forecast.selectedTier,
      headroom.cognitiveHeadroomIndex,
      forecast.predictedSecondsToCritical,
      forecast.forecastConfidence,
      steer,
      lat,
      ts
    );

    const end = process.hrtime.bigint();
    coreLatenciesNs.push(end - start);
  }

  // 2. BENCHMARK: Full End-to-End Cycle (with external Python ML HTTP & SQLite async IO)
  const fullLatenciesNs: bigint[] = [];
  for (let i = 0; i < 200; i++) {
    const ear = 0.28 + Math.sin(i * 0.1) * 0.05;
    const mar = 0.15 + Math.cos(i * 0.1) * 0.05;
    const steer = 1.5 + Math.sin(i * 0.2) * 2.0;
    const lat = 0.04 + Math.cos(i * 0.15) * 0.02;
    const ts = 1700000000000 + (i * 100);

    const start = process.hrtime.bigint();
    await InterventionEngine.processSafetyCycle(
      testVehicleId,
      undefined,
      ear,
      mar,
      steer,
      lat,
      0,
      75.0,
      undefined,
      ts
    );
    const end = process.hrtime.bigint();
    fullLatenciesNs.push(end - start);
  }

  const coreStats = getStats(coreLatenciesNs);
  const fullStats = getStats(fullLatenciesNs);

  console.log('========================================================================================');
  console.log(`⏱️  FLEETGUARD AI — SAFETY EXECUTION LATENCY BENCHMARK`);
  console.log('========================================================================================');
  console.log('1. Core In-Memory Engine (Path A Headroom + Path B Forecast + Macro + Workload Gate, N=1000):');
  console.log(`   Min Latency  : ${coreStats.min.toFixed(4)} ms (${(coreStats.min * 1000).toFixed(1)} µs)`);
  console.log(`   Median (p50) : ${coreStats.p50.toFixed(4)} ms (${(coreStats.p50 * 1000).toFixed(1)} µs)`);
  console.log(`   Mean Latency : ${coreStats.mean.toFixed(4)} ms (${(coreStats.mean * 1000).toFixed(1)} µs)`);
  console.log(`   p95 Latency  : ${coreStats.p95.toFixed(4)} ms (${(coreStats.p95 * 1000).toFixed(1)} µs)`);
  console.log(`   p99 Latency  : ${coreStats.p99.toFixed(4)} ms (${(coreStats.p99 * 1000).toFixed(1)} µs)`);
  console.log(`   Max Latency  : ${coreStats.max.toFixed(4)} ms (${(coreStats.max * 1000).toFixed(1)} µs)`);
  console.log('----------------------------------------------------------------------------------------');
  console.log('2. Full End-to-End Cycle (Including FastAPI Python ML HTTP call + SQLite persistence, N=200):');
  console.log(`   Min Latency  : ${fullStats.min.toFixed(3)} ms`);
  console.log(`   Median (p50) : ${fullStats.p50.toFixed(3)} ms`);
  console.log(`   Mean Latency : ${fullStats.mean.toFixed(3)} ms`);
  console.log(`   p95 Latency  : ${fullStats.p95.toFixed(3)} ms`);
  console.log(`   p99 Latency  : ${fullStats.p99.toFixed(3)} ms`);
  console.log(`   Max Latency  : ${fullStats.max.toFixed(3)} ms`);
  console.log('========================================================================================');

  // Purge benchmark rows
  await prisma.forecastLog.deleteMany({ where: { vehicleId: testVehicleId } });
  await prisma.$disconnect();
}

runBenchmark().catch(console.error);
