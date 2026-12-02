import { PrismaClient } from '@prisma/client';
import { TelemetrySimulator } from '../services/telemetry.simulator';
import { ForecastEngine } from '../services/forecast.engine';
import { WorkloadGateService } from '../services/workload-gate.service';
import { InterventionEngine } from '../services/intervention.engine';

const prisma = new PrismaClient();

async function runScenarioA() {
  console.log('================================================================');
  console.log('🛡️  RUNNING REAL SCENARIO A EXECUTION & COLLECTING DB EVIDENCE');
  console.log('================================================================\n');

  // Find or create test vehicle
  let vehicle = await prisma.vehicle.findFirst({ include: { driver: true } });
  if (!vehicle) {
    vehicle = await prisma.vehicle.create({
      data: {
        id: 'test-scenario-vehicle-id',
        plateNumber: 'KA-01-EQ-9821',
        model: 'Volvo FH16',
        manufacturer: 'Volvo Trucks',
        status: 'ACTIVE'
      },
      include: { driver: true }
    });
  }

  const testVehicleId = vehicle.id;
  const testDriverId = vehicle.driverId || undefined;
  const activeTrip = await prisma.trip.findFirst({ where: { vehicleId: testVehicleId } });
  const testTripId = activeTrip?.id || undefined;

  ForecastEngine.resetForecast(testVehicleId);
  WorkloadGateService.clearPending(testVehicleId);

  // Clear previous test logs for clean evidence
  await prisma.forecastLog.deleteMany({
    where: { vehicleId: testVehicleId }
  });

  const startTime = Date.now();
  let firstProactiveTierEvent: any = null;
  let reactiveThresholdCrossingEvent: any = null;
  const timelineEvents: any[] = [];

  console.log(`Starting Scenario A simulation at ${new Date(startTime).toISOString()}...\n`);

  // Run Scenario A progression over 80 seconds at 10Hz (800 ticks, step = 100ms)
  for (let tick = 0; tick <= 800; tick++) {
    const elapsedSec = tick / 10.0;
    const currentTimestamp = startTime + tick * 100;

    // SCENARIO A formula:
    // Steadily decreases EAR from 0.32 down to 0.08 over 70 seconds
    const progress = Math.min(1.0, elapsedSec / 70.0);
    const ear = 0.32 - (progress * 0.24); // 0.32 down to 0.08
    const mar = 0.12 + (progress * 0.40); // 0.12 up to 0.52
    
    // Lane drift & corrective steering occurs as micro-sleep deepens past t=55s
    const steerRate = elapsedSec > 55.0 ? 16.5 : 1.2;
    const latAccel = elapsedSec > 55.0 ? 0.20 : 0.03;
    const speed = 75.0;
    const rawStage = ear < 0.22 ? (ear < 0.15 ? 3 : 2) : 0;

    // Ingest telemetry into closed-loop safety pipeline every 5 ticks (500ms), matching simulator
    if (tick % 5 === 0) {
      const assessment = await InterventionEngine.processSafetyCycle(
        testVehicleId,
        testDriverId,
        ear,
        mar,
        steerRate,
        latAccel,
        rawStage,
        speed,
        testTripId,
        currentTimestamp
      );

      const chI = assessment.cognitiveHeadroom.cognitiveHeadroomIndex;
      const predSec = assessment.cognitiveHeadroom.predicted_seconds_to_critical;
      const conf = assessment.cognitiveHeadroom.forecast_confidence;
      const tier = assessment.cognitiveHeadroom.forecast_tier;
      const delayed = assessment.cognitiveHeadroom.forecast_delayed;
      const action = assessment.cognitiveHeadroom.recommendedIntervention;

      // Capture first proactive tier firing
      if (!firstProactiveTierEvent && tier && tier !== 'NONE' && typeof predSec === 'number' && predSec > 0) {
        firstProactiveTierEvent = {
          tick,
          elapsedSec,
          timestamp: new Date(currentTimestamp).toISOString(),
          timeFormatted: new Date(currentTimestamp).toLocaleTimeString(),
          chI,
          predicted_seconds_to_critical: predSec,
          forecast_confidence: conf,
          forecast_tier: tier,
          action
        };
        timelineEvents.push({
          timeFormatted: new Date(currentTimestamp).toLocaleTimeString(),
          event: `FIRST PROACTIVE TIER FIRED (${tier})`,
          detail: `CH_I=${chI.toFixed(3)}, ${predSec}s to critical, Confidence=${((conf || 0) * 100).toFixed(0)}%`
        });
      }

      // Capture crossing of 0.30 critical threshold
      if (!reactiveThresholdCrossingEvent && chI <= 0.30) {
        reactiveThresholdCrossingEvent = {
          tick,
          elapsedSec,
          timestamp: new Date(currentTimestamp).toISOString(),
          timeFormatted: new Date(currentTimestamp).toLocaleTimeString(),
          chI,
          predicted_seconds_to_critical: predSec,
          action
        };
        timelineEvents.push({
          timeFormatted: new Date(currentTimestamp).toLocaleTimeString(),
          event: `CRITICAL THRESHOLD (0.30) CROSSED`,
          detail: `CH_I=${chI.toFixed(3)}, Reactive Action: ${action}`
        });
      }
    }
  }

  // Wait 1 second for asynchronous Prisma log creations to persist in DB
  await new Promise((r) => setTimeout(r, 1000));

  // Fetch actual persisted ForecastLog rows from SQLite database
  const rawLogs = await prisma.forecastLog.findMany({
    where: { vehicleId: testVehicleId },
    orderBy: { createdAt: 'asc' }
  });

  console.log('--- 1. FIRST PROACTIVE TIER FIRED ---');
  console.log(JSON.stringify(firstProactiveTierEvent, null, 2));

  console.log('\n--- 2. REACTIVE THRESHOLD (0.30) CROSSED ---');
  console.log(JSON.stringify(reactiveThresholdCrossingEvent, null, 2));

  let timeGapSec = null;
  if (firstProactiveTierEvent && reactiveThresholdCrossingEvent) {
    const t1 = new Date(firstProactiveTierEvent.timestamp).getTime();
    const t2 = new Date(reactiveThresholdCrossingEvent.timestamp).getTime();
    timeGapSec = (t2 - t1) / 1000.0;
    console.log(`\n>>> NUMERIC TIME GAP: ${timeGapSec.toFixed(1)} SECONDS between proactive alert and actual critical failure.\n`);
  }

  console.log(`--- 3. PERSISTED FORECASTLOG ROWS IN DATABASE (Total: ${rawLogs.length}) ---`);
  // Print selected samples of raw ForecastLog records across the timeline
  const sampleIndices = [
    0,
    Math.floor(rawLogs.length * 0.25),
    Math.floor(rawLogs.length * 0.5),
    Math.floor(rawLogs.length * 0.75),
    rawLogs.length - 1
  ].filter((idx) => idx >= 0 && idx < rawLogs.length);

  const sampledLogs = sampleIndices.map((i) => rawLogs[i]);
  console.log(JSON.stringify(sampledLogs, null, 2));

  await prisma.$disconnect();
}

runScenarioA().catch((err) => {
  console.error('Scenario A execution error:', err);
  process.exit(1);
});
