/**
 * FleetGuard AI — Master Test Runner & Zero-DB-Leakage Auditor
 * 
 * Runs all 8 test suites sequentially in one ordered run:
 * 1. Stage 1 Macro Fatigue Engine Suite (62 assertions)
 * 2. Stage 2 Time-to-Critical Engine Suite (42 assertions, including Test 13 purge)
 * 3. Scenario A Escalation & Determinism (3 runs, 5 assertions)
 * 4. Scenario D Threshold Coupling & 7-Slope Sweep (6 runs, 6 assertions)
 * 5. Scenario E False-Positive Guard (3 runs, 5 assertions)
 * 6. Scenario F Sustained-Open Speech Re-run (3 runs, 5 assertions)
 * 7. Var(MAR) Sensitivity Analysis (180 windows, 6 classes, 3 thresholds)
 * 8. Safety Cycle Latency Benchmark (1,000 cycles, mean/p95/p99)
 * 
 * Verifies and prints the exact ForecastLog DB row count before and after each suite.
 */

import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import * as path from 'path';

const prisma = new PrismaClient();

interface SuiteConfig {
  id: number;
  name: string;
  scriptPath: string;
  expectedCategory: string;
}

const SUITES: SuiteConfig[] = [
  {
    id: 1,
    name: 'Stage 1 Macro Fatigue Engine Suite',
    scriptPath: 'src/test/macro-fatigue.service.test.ts',
    expectedCategory: 'Unit / Functional (62 assertions)'
  },
  {
    id: 2,
    name: 'Stage 2 Time-to-Critical Forecast Suite',
    scriptPath: 'src/test/forecast.engine.test.ts',
    expectedCategory: 'Unit / Functional (42 assertions, Test 13 Purge)'
  },
  {
    id: 3,
    name: 'Scenario A Escalation & Determinism',
    scriptPath: 'src/test/run_scenario_a_three_times.ts',
    expectedCategory: 'End-to-End Benchmark (3 Runs, 0.0s Variance)'
  },
  {
    id: 4,
    name: 'Scenario D Threshold Coupling & 7-Slope Sweep',
    scriptPath: 'src/test/run_scenario_d_macro_fatigue.ts',
    expectedCategory: 'End-to-End Benchmark (OFF/ON Hash Identical, 7 Slopes)'
  },
  {
    id: 5,
    name: 'Scenario E False-Positive Guard',
    scriptPath: 'src/test/run_scenario_e_false_positive_guard.ts',
    expectedCategory: 'End-to-End Benchmark (3 Runs, 0 False Alerts)'
  },
  {
    id: 6,
    name: 'Scenario F Sustained-Open Speech Re-run',
    scriptPath: 'src/test/run_scenario_f_talking_singing.ts',
    expectedCategory: 'End-to-End Benchmark (3 Runs, Shouting/Held Vowel)'
  },
  {
    id: 7,
    name: 'Var(MAR) Speech Sensitivity Analysis',
    scriptPath: 'src/test/mar_sensitivity_analysis.ts',
    expectedCategory: 'Empirical Benchmark (180 Windows, 6 Classes, 3 Thetas)'
  },
  {
    id: 8,
    name: 'Safety Cycle Latency Benchmark',
    scriptPath: 'src/test/benchmark_safety_cycle_latency.ts',
    expectedCategory: 'Performance Benchmark (1,000 Safety Cycles)'
  },
  {
    id: 9,
    name: 'Fatigue Forecast Window Suite',
    scriptPath: 'src/test/forecast-window.test.ts',
    expectedCategory: 'Unit / Functional (14 assertions, 2-minute ring buffer)'
  }
];

interface SuiteAuditResult {
  suiteId: number;
  name: string;
  status: 'PASSED' | 'FAILED';
  durationMs: number;
  dbCountBefore: number;
  dbCountAfter: number;
  dbDelta: number;
}

async function runMasterAuditedSuite() {
  console.log('========================================================================================');
  console.log('🚀 FLEETGUARD AI: MASTER TEST SUITE RUNNER & DATABASE LEAKAGE AUDIT');
  console.log('========================================================================================\n');

  // Purge any stale test rows before initial baseline
  const testVehicles = [
    'test-persistence-vehicle',
    'scenario-a-determinism-vehicle',
    'scenario-d-verification-vehicle',
    'scenario-e-verification-vehicle',
    'scenario-f-verification-vehicle',
    'benchmark-safety-cycle-vehicle',
    'latency-benchmark-vehicle',
    '5037002e-dc48-4fae-b082-05f8144f8d78',
    'KA-01-EQ-9821'
  ];

  await prisma.forecastLog.deleteMany({
    where: { vehicleId: { in: testVehicles } }
  });

  const globalStartDbCount = await prisma.forecastLog.count();
  console.log(`[Baseline Audit] Initial ForecastLog row count in dev.db: ${globalStartDbCount}\n`);

  const auditResults: SuiteAuditResult[] = [];
  const projectRoot = path.resolve(__dirname, '../..');

  for (const suite of SUITES) {
    console.log(`\n----------------------------------------------------------------------------------------`);
    console.log(`▶️  RUNNING SUITE ${suite.id}/8: ${suite.name}`);
    console.log(`    Category: ${suite.expectedCategory}`);
    console.log(`    Script:   ${suite.scriptPath}`);

    const countBefore = await prisma.forecastLog.count();
    console.log(`    [DB Check Before] ForecastLog rows: ${countBefore}`);

    const tStart = Date.now();
    let status: 'PASSED' | 'FAILED' = 'PASSED';

    try {
      execSync(`npx ts-node ${suite.scriptPath}`, {
        cwd: projectRoot,
        stdio: 'inherit',
        env: { ...process.env, TS_NODE_TRANSPILE_ONLY: 'true' }
      });
    } catch (err: any) {
      status = 'FAILED';
      console.error(`❌ Suite ${suite.id} failed with exit error:`, err.message);
    }

    const tElapsed = Date.now() - tStart;
    const countAfter = await prisma.forecastLog.count();
    const delta = countAfter - countBefore;

    console.log(`    [DB Check After]  ForecastLog rows: ${countAfter} (Delta: ${delta >= 0 ? '+' : ''}${delta})`);
    if (delta === 0) {
      console.log(`    ✅ DB INTEGRITY: Zero row leakage verified for Suite ${suite.id}.`);
    } else {
      console.error(`    ❌ DB LEAK DETECTED: Suite ${suite.id} leaked ${delta} rows!`);
    }

    auditResults.push({
      suiteId: suite.id,
      name: suite.name,
      status,
      durationMs: tElapsed,
      dbCountBefore: countBefore,
      dbCountAfter: countAfter,
      dbDelta: delta
    });
  }

  const globalEndDbCount = await prisma.forecastLog.count();
  const globalDelta = globalEndDbCount - globalStartDbCount;

  console.log('\n\n========================================================================================');
  console.log('📋 MASTER SUITE AUDIT & DATABASE INTEGRITY REPORT');
  console.log('========================================================================================\n');

  console.table(auditResults.map(r => ({
    'Suite #': r.suiteId,
    'Suite Name': r.name,
    'Status': r.status === 'PASSED' ? '✅ PASSED' : '❌ FAILED',
    'Duration': `${(r.durationMs / 1000).toFixed(2)}s`,
    'DB Before': r.dbCountBefore,
    'DB After': r.dbCountAfter,
    'DB Leak': r.dbDelta === 0 ? '0 (Clean)' : `+${r.dbDelta} LEAK`
  })));

  console.log('\n----------------------------------------------------------------------------------------');
  console.log(`Total Initial ForecastLog rows: ${globalStartDbCount}`);
  console.log(`Total Final ForecastLog rows:   ${globalEndDbCount}`);
  console.log(`Net Database Leakage:           ${globalDelta} rows (${globalDelta === 0 ? '✅ 100% CLEAN - ZERO LEAKS' : '❌ LEAK DETECTED'})`);
  console.log('========================================================================================\n');

  await prisma.$disconnect();

  const allPassed = auditResults.every(r => r.status === 'PASSED' && r.dbDelta === 0);
  if (!allPassed) {
    console.error('One or more suites failed or leaked rows!');
    process.exit(1);
  } else {
    console.log(`🎉 ALL ${auditResults.length} SUITES COMPLETED SUCCESSFULLY WITH ZERO DATABASE LEAKAGE!\n`);
    process.exit(0);
  }
}

runMasterAuditedSuite().catch(err => {
  console.error('Master runner fatal error:', err);
  process.exit(1);
});
