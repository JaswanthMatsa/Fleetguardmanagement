import { BandService } from '../services/band.service';
import { Router, Request, Response } from 'express';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';
import { SafetyStateEngine } from '../services/safety-state.engine';
import { RecoveryEngine } from '../services/recovery.engine';
import { TelemetrySimulator } from '../services/telemetry.simulator';
import { WorkloadGateService } from '../services/workload-gate.service';

const router = Router();
const prisma = new PrismaClient();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

// Pre-built scenario presets
const PRESET_SCENARIOS = [
  {
    id: 'preset-highway-microsleep',
    name: 'High-Speed Highway Micro-Sleep',
    description: 'Driver eyes close at 95 km/h on straight expressway. High cognitive headroom allows full Level 3 siren.',
    speed: 95.0,
    ear: 0.12,
    mar: 0.15,
    steerRate: 1.0,
    latAccel: 0.03,
    sessionHours: 4.5
  },
  {
    id: 'preset-swerve-startle-prevention',
    name: 'Critical Swerve / Startle Suppression',
    description: 'Driver encounters obstacle and performs rapid emergency swerve. Low headroom suppresses acoustic siren to prevent driver panic.',
    speed: 80.0,
    ear: 0.18,
    mar: 0.20,
    steerRate: 35.0,
    latAccel: 0.45,
    sessionHours: 6.0
  },
  {
    id: 'preset-late-night-fatigue',
    name: 'Circadian 03:00 AM Extended Haul',
    description: '8-hour long-haul run with elevated yawn frequency and prolonged eye closure requiring extended recovery window (T_rec).',
    speed: 72.0,
    ear: 0.16,
    mar: 0.65,
    steerRate: 8.0,
    latAccel: 0.12,
    sessionHours: 8.5
  }
];

// GET /api/simulation/presets
router.get('/presets', (_req: Request, res: Response) => {
  return res.status(200).json(PRESET_SCENARIOS);
});

// GET /api/simulation/corridors
router.get('/corridors', (_req: Request, res: Response) => {
  const { PRESET_CORRIDORS } = require('../services/osrm.service');
  return res.status(200).json(PRESET_CORRIDORS);
});

// GET /api/simulation/cities (Searchable Pan-India Cities & Logistics Hubs)
router.get('/cities', (_req: Request, res: Response) => {
  const { INDIAN_CITIES } = require('../data/indian-cities');
  return res.status(200).json(INDIAN_CITIES);
});

// POST /api/simulation/calculate-route
router.post('/calculate-route', async (req: Request, res: Response) => {
  try {
    const { originLat, originLng, destLat, destLng } = req.body;
    if (originLat === undefined || originLng === undefined || destLat === undefined || destLng === undefined) {
      return res.status(400).json({ error: 'originLat, originLng, destLat, and destLng are required' });
    }
    const { OSRMService } = require('../services/osrm.service');
    const route = await OSRMService.getRoute(
      parseFloat(originLat),
      parseFloat(originLng),
      parseFloat(destLat),
      parseFloat(destLng)
    );
    return res.status(200).json({
      distanceKm: route.distanceKm,
      durationHours: route.durationHours,
      waypointsCount: route.coordinates.length,
      coordinates: route.coordinates
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Route calculation failed: ' + error.message });
  }
});

// GET /api/simulation/status/:vehicleId
router.get('/status/:vehicleId', (req: Request, res: Response) => {
  const { vehicleId } = req.params;
  const { TelemetrySimulator } = require('../services/telemetry.simulator');
  const state = TelemetrySimulator.getVehicleState(vehicleId);
  if (!state) {
    return res.status(404).json({ error: 'Vehicle simulation state not found' });
  }
  return res.status(200).json(state);
});

// POST /api/simulation/start
router.post('/start', async (req: Request, res: Response) => {
  try {
    const {
      vehicleId,
      driverId,
      corridorId,
      originLat,
      originLng,
      originName,
      destLat,
      destLng,
      destinationName,
      speed = 80
    } = req.body;

    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId is required' });
    }
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    const state = await TelemetrySimulator.startTrip({
      vehicleIdOrPlate: vehicleId,
      driverId,
      corridorId,
      originLat: originLat !== undefined ? parseFloat(originLat) : undefined,
      originLng: originLng !== undefined ? parseFloat(originLng) : undefined,
      originName,
      destLat: destLat !== undefined ? parseFloat(destLat) : undefined,
      destLng: destLng !== undefined ? parseFloat(destLng) : undefined,
      destinationName,
      speed: parseFloat(speed) || 80
    });
    return res.status(200).json({
      success: true,
      message: `Started trip simulation for ${vehicleId}`,
      state
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to start trip simulation: ' + error.message });
  }
});

// POST /api/simulation/pause
router.post('/pause', (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.body;
    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId is required' });
    }
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    const success = TelemetrySimulator.pauseSimulation(vehicleId);
    return res.status(200).json({
      success,
      message: success ? `Paused simulation for ${vehicleId}` : `Vehicle ${vehicleId} not found`
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to pause simulation: ' + error.message });
  }
});

// POST /api/simulation/resume
router.post('/resume', (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.body;
    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId is required' });
    }
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    const success = TelemetrySimulator.resumeSimulation(vehicleId);
    return res.status(200).json({
      success,
      message: success ? `Resumed simulation for ${vehicleId}` : `Vehicle ${vehicleId} not found`
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to resume simulation: ' + error.message });
  }
});

// POST /api/simulation/stop
router.post('/stop', async (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.body;
    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId is required' });
    }
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    const success = await TelemetrySimulator.stopTrip(vehicleId);
    return res.status(200).json({
      success,
      message: success ? `Stopped simulation and finalized trip for ${vehicleId}` : `Vehicle ${vehicleId} not found`
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to stop simulation: ' + error.message });
  }
});

// POST /api/simulation/speed
router.post('/speed', (req: Request, res: Response) => {
  try {
    const { vehicleId, speed } = req.body;
    if (!vehicleId || speed === undefined) {
      return res.status(400).json({ error: 'vehicleId and speed are required' });
    }
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    const success = TelemetrySimulator.setSpeed(vehicleId, parseFloat(speed));
    return res.status(200).json({
      success,
      message: success ? `Updated speed to ${speed} km/h for ${vehicleId}` : `Vehicle ${vehicleId} not found`
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to update speed: ' + error.message });
  }
});

// GET /api/simulation/time-scale & POST /api/simulation/time-scale
router.get('/time-scale', (_req: Request, res: Response) => {
  return res.status(200).json({ timeScale: TelemetrySimulator.getTimeScale() });
});

router.post('/time-scale', (req: Request, res: Response) => {
  const scale = Number(req.body?.timeScale ?? 1);
  const applied = TelemetrySimulator.setTimeScale(isNaN(scale) ? 1 : scale);
  return res.status(200).json({ success: true, timeScale: applied });
});

// POST /api/simulation/ingest-gps (External Real-World GPS / Mobile Telemetry Ingestion)
router.post('/ingest-gps', async (req: Request, res: Response) => {
  try {
    const { vehicleId = 'KA-01-EQ-9821', latitude, longitude, speed, heading, steerRate, latAccel } = req.body;
    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'latitude and longitude are required' });
    }
    const result = await TelemetrySimulator.ingestLiveGps(String(vehicleId), {
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: speed !== undefined ? Number(speed) : undefined,
      heading: heading !== undefined ? Number(heading) : undefined,
      steerRate: steerRate !== undefined ? Number(steerRate) : undefined,
      latAccel: latAccel !== undefined ? Number(latAccel) : undefined
    });
    if (!result) {
      return res.status(404).json({ error: `Vehicle ${vehicleId} not found` });
    }
    return res.status(200).json({ success: true, telemetry: result });
  } catch (error: any) {
    return res.status(500).json({ error: 'GPS ingestion failed: ' + error.message });
  }
});

// POST /api/simulation/run
router.post('/run', async (req: Request, res: Response) => {
  try {
    const {
      name = 'Custom What-If Scenario',
      speed = 75.0,
      ear = 0.28,
      mar = 0.15,
      steerRate = 2.0,
      latAccel = 0.05,
      sessionHours = 3.0
    } = req.body;

    const numSpeed = parseFloat(speed);
    const numEar = parseFloat(ear);
    const numMar = parseFloat(mar);
    const numSteer = parseFloat(steerRate);
    const numLat = parseFloat(latAccel);
    const numSession = parseFloat(sessionHours);

    // 1. Evaluate Headroom & Alert Modulation
    const rawStage = numEar < 0.22 ? (numEar < 0.15 ? 3 : 2) : numMar >= 0.45 ? 1 : 0;
    const headroom = SafetyStateEngine.evaluateHeadroom({
      ear: numEar,
      mar: numMar,
      steerRate: numSteer,
      latAccel: numLat,
      rawStage,
      speed: numSpeed
    });

    // 1b. Project Stage 1 Macro Fatigue, Stage 2 Forecast Trajectory, and Workload Gate for What-If display
    const projectedMacroMfi = Math.min(
      1.0,
      Math.max(
        0.0,
        0.4 * Math.min(1, Math.max(0, (numMar - 0.35) / 0.25)) +
          0.4 * Math.min(1, Math.max(0, (0.24 - numEar) / 0.12)) +
          0.2 * Math.min(1, Math.max(0, (numSession - 4.0) / 6.0))
      )
    );
    const macroActive = projectedMacroMfi >= 0.65;
    const targetThreshold = macroActive ? 0.40 : 0.30;
    const isHighWorkload = WorkloadGateService.isHighWorkloadManeuver(numSteer, numLat);

    const isFatigueDeclining = numEar < 0.24 || numMar >= 0.45 || headroom.cognitiveHeadroomIndex < 0.55;
    let forecastSlope: number | null = null;
    let predictedSecondsToCritical: number | null = null;
    let forecastConfidence = 0.12;
    let forecastTier = 'NONE';
    let recentHistory: { timestamp: number; chI: number }[] = [];
    const nowMs = Date.now();

    if (isFatigueDeclining) {
      const slopeMagnitude = Math.max(0.0022, (0.28 - Math.min(0.28, numEar)) * 0.03 + (numSession / 12) * 0.002);
      forecastSlope = -Math.round(slopeMagnitude * 10000) / 10000;
      const gap = headroom.cognitiveHeadroomIndex - targetThreshold;
      predictedSecondsToCritical = gap <= 0 ? 0 : Math.round(gap / slopeMagnitude);
      forecastConfidence = Math.min(0.96, 0.72 + (0.28 - Math.min(0.28, numEar)) * 1.2);
      if (predictedSecondsToCritical <= 30) forecastTier = 'TIER_3_ACOUSTIC_EMERGENCY';
      else if (predictedSecondsToCritical <= 60) forecastTier = 'TIER_2_HAPTIC';
      else forecastTier = 'TIER_1_VISUAL';

      const startChi = Math.min(0.95, headroom.cognitiveHeadroomIndex + slopeMagnitude * 60);
      for (let idx = 0; idx < 15; idx++) {
        const frac = idx / 14;
        recentHistory.push({
          timestamp: nowMs - (14 - idx) * 4000,
          chI: Math.round((startChi - (startChi - headroom.cognitiveHeadroomIndex) * frac) * 1000) / 1000
        });
      }
    } else {
      for (let idx = 0; idx < 15; idx++) {
        recentHistory.push({
          timestamp: nowMs - (14 - idx) * 4000,
          chI: headroom.cognitiveHeadroomIndex
        });
      }
    }

    headroom.predicted_seconds_to_critical = predictedSecondsToCritical;
    headroom.forecast_confidence = Math.round(forecastConfidence * 100) / 100;
    headroom.forecast_slope = forecastSlope;
    headroom.forecast_active = isFatigueDeclining;
    headroom.forecast_tier = forecastTier;
    headroom.forecast_delayed = isFatigueDeclining && isHighWorkload;
    headroom.delay_reason =
      isFatigueDeclining && isHighWorkload
        ? `Proactive alert deferred during high-workload maneuver (SteerRate=${numSteer.toFixed(1)}°/s, |a_lat|=${numLat.toFixed(2)}g).`
        : undefined;
    headroom.recent_ch_i_history = recentHistory;
    headroom.macroMfi = Math.round(projectedMacroMfi * 1000) / 1000;
    headroom.macroState = macroActive ? 'ADVISORY_ACTIVE' : projectedMacroMfi >= 0.55 ? 'HYSTERESIS' : 'INACTIVE';
    headroom.forecastTargetThreshold = targetThreshold;
    headroom.macroAdvisoryEmitted = macroActive;

    // 2. Evaluate Dynamic Recovery Window (T_rec)
    const tRec = RecoveryEngine.calculateRecoveryWindow(numSession, 2);

    // 3. Query FastAPI ML Microservice (Port 5001) with calibrated fallback
    let riskScore = 0.12;
    let riskLevel = 'LOW';
    let recommendedAction = 'Nominal Driving Parameters • Safe Fleet Operation';
    let featureContributions: { factor: string; impact: number; status: string }[] = [];
    let mlSource: 'fastapi_ml' | 'heuristic_fallback' = 'heuristic_fallback';

    try {
      const mlResp = await axios.post(
        `${ML_SERVICE_URL}/predict`,
        {
          speed: numSpeed,
          ear: numEar,
          mar: numMar,
          steer_rate: numSteer,
          lat_accel: numLat,
          session_hours: numSession,
          engine_temp: 90.0,
          hour_of_day: new Date().getHours(),
          cumulative_strain: 2
        },
        { timeout: 1000 }
      );
      if (mlResp.data && mlResp.data.risk_probability !== undefined) {
        riskScore = Number(mlResp.data.risk_probability);
        riskLevel = String(mlResp.data.risk_level || 'LOW');
        recommendedAction = String(mlResp.data.recommended_action || recommendedAction);
        featureContributions = Array.isArray(mlResp.data.feature_contributions)
          ? mlResp.data.feature_contributions
          : [];
        // The service answers with its formula until ml/src/train.py has been run.
        mlSource = mlResp.data.source === 'model' ? 'fastapi_ml' : 'heuristic_fallback';
      }
    } catch {
      const fatigue = Math.min(1.0, Math.max(0.0, (0.26 - numEar) / 0.14));
      const yawn = Math.min(1.0, Math.max(0.0, (numMar - 0.35) / 0.30));
      const spd = Math.min(1.0, Math.max(0.0, numSpeed / 120.0));
      const maneuver = Math.min(1.0, (Math.abs(numSteer) / 35.0) * 0.6 + (Math.abs(numLat) / 0.45) * 0.4);
      const dur = Math.min(1.0, Math.max(0.0, numSession / 10.0));
      const coupling = 0.14 * fatigue * spd;

      riskScore = Math.min(
        0.99,
        Math.max(0.02, 0.48 * fatigue + 0.14 * yawn + 0.10 * spd + 0.14 * maneuver + 0.09 * dur + coupling)
      );

      if (riskScore >= 0.75) {
        riskLevel = 'CRITICAL';
        recommendedAction = 'Immediate Level 3 Emergency Intervention & Automated Rest Stop Route Lock';
      } else if (riskScore >= 0.50) {
        riskLevel = 'HIGH';
        recommendedAction = 'Level 2 Warning Alert & Dispatch Safety Notification to Operations';
      } else if (riskScore >= 0.25) {
        riskLevel = 'MODERATE';
        recommendedAction = 'Level 1 Advisory HUD Visual Cue & Continuous Monitoring';
      }

      featureContributions = [
        { factor: 'Driver Fatigue (EAR)', impact: Math.round(fatigue * 0.55 * 1000) / 1000, status: fatigue > 0.2 ? 'ELEVATED' : 'NORMAL' },
        { factor: 'Highway Cruising Speed', impact: Math.round(spd * 0.22 * 1000) / 1000, status: numSpeed > 85 ? 'ELEVATED' : 'NORMAL' },
        { factor: 'Kinematic Maneuvering', impact: Math.round(maneuver * 0.32 * 1000) / 1000, status: maneuver > 0.35 ? 'ELEVATED' : 'NORMAL' },
        { factor: 'Yawning / Ocular Strain', impact: Math.round(yawn * 0.22 * 1000) / 1000, status: yawn > 0.25 ? 'ELEVATED' : 'NORMAL' },
        { factor: 'Cumulative Shift Duration', impact: Math.round(dur * 0.18 * 1000) / 1000, status: numSession > 6 ? 'ELEVATED' : 'NORMAL' }
      ].sort((a, b) => b.impact - a.impact);
    }

    // Save simulation record
    const simRecord = await prisma.scenarioSimulation.create({
      data: {
        name,
        speed: numSpeed,
        ear: numEar,
        mar: numMar,
        steerRate: numSteer,
        latAccel: numLat,
        sessionHours: numSession,
        predictedRisk: Math.round(riskScore * 1000) / 1000,
        predictedLevel: riskLevel
      }
    });

    return res.status(200).json({
      simulationId: simRecord.id,
      name,
      mlSource,
      inputs: {
        speed: numSpeed,
        ear: numEar,
        mar: numMar,
        steerRate: numSteer,
        latAccel: numLat,
        sessionHours: numSession
      },
      cognitiveHeadroom: headroom,
      recoveryWindowSec: tRec,
      riskScore: Math.round(riskScore * 1000) / 10, // as percentage
      riskProbability: Math.round(riskScore * 1000) / 1000,
      riskLevel,
      recommendedAction,
      featureContributions,
      featureBreakdown: featureContributions.map((item) => ({
        factor: item.factor,
        contribution: Math.round(item.impact * 100)
      })),
      createdAt: simRecord.createdAt
    });
  } catch (error: any) {
    console.error('Run simulation error:', error);
    return res.status(500).json({ error: 'Simulation execution failed: ' + error.message });
  }
});

// POST /api/simulation/band — wear or remove a simulated wrist band
router.post('/band', (req: Request, res: Response) => {
  const state = TelemetrySimulator.findState(String(req.body?.vehicleId ?? ''));
  if (!state) return res.status(404).json({ error: 'Vehicle not found' });
  BandService.simulate(state.vehicleId, req.body.on === true);
  return res.json({ on: req.body.on === true });
});

// POST /api/simulation/trigger-scenario (Section 14 Repeatable Demo)
router.post('/trigger-scenario', (req: Request, res: Response) => {
  try {
    const { scenario = 'NORMAL', vehicleId } = req.body;
    const { TelemetrySimulator } = require('../services/telemetry.simulator');
    TelemetrySimulator.triggerScenario(scenario, vehicleId);
    return res.status(200).json({
      success: true,
      message: `Triggered ${scenario} on ${vehicleId || 'all fleet vehicles'}`
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to trigger demo scenario: ' + error.message });
  }
});

export let activeDemoPayload: any = null;

// POST /api/simulation/demo-state (For UI Screenshot Verification)
router.post('/demo-state', (req: Request, res: Response) => {
  try {
    const { mode = 'ACTIVE', vehicleId = 'KA-01-EQ-9821' } = req.body;
    const { getIO } = require('../socket/telemetry.socket');
    const { MacroFatigueService } = require('../services/macro-fatigue.service');
    const io = getIO();
    if (!io) return res.status(503).json({ error: 'Socket.IO not initialized' });

    TelemetrySimulator.pauseSimulation(vehicleId);

    const targetUuid = '5037002e-dc48-4fae-b082-05f8144f8d78';
    let payload: any;
    if (mode === 'ACTIVE') {
      MacroFatigueService.primeSessionForDemo(vehicleId, true);
      MacroFatigueService.primeSessionForDemo(targetUuid, true);
      payload = {
        vehicleId,
        plateNumber: vehicleId,
        driverId: 'c5a2b7eb-2877-46b9-a58d-164989375a70',
        driverName: 'Rajesh Kumar (Senior Pilot)',
        cognitiveHeadroom: {
          cognitiveHeadroomIndex: 0.520,
          headroomLevel: 'MODERATE',
          rawStage: 1,
          modulatedStage: 1,
          isSuppressed: false,
          recommendedIntervention: 'LEVEL_1_VISUAL',
          safetyVectorBreakdown: {
            ocularStrain: 0.18,
            oralStrain: 0.14,
            steeringStrain: 0.10,
            lateralKinematicStrain: 0.06
          },
          predicted_seconds_to_critical: 125,
          forecast_confidence: 0.88,
          forecast_slope: -0.0028,
          forecast_active: true,
          forecast_tier: 'TIER_1_VISUAL',
          macroMfi: 0.784,
          macroState: 'ADVISORY_ACTIVE',
          forecastTargetThreshold: 0.40,
          macroAdvisoryEmitted: true,
          tier1Text: 'Stage 1 Macro Advisory: Fatigue Accumulating (Target Shifted 0.40)'
        },
        recoveryState: {
          vehicleId,
          activeStage: 0,
          requiredRecoveryWindowSec: 4.5,
          observedAttentiveSec: 0.0,
          isRecovered: true
        },
        mlRisk: {
          riskProbability: 0.45,
          riskScorePct: 45.0,
          riskLevel: 'MODERATE',
          recommendedAction: 'Macro Fatigue Advisory Active • Caution Advised',
          featureContributions: [
            { factor: 'Driver Fatigue (EAR/MAR)', impact: 0.42, status: 'ELEVATED' },
            { factor: 'Cruising Speed', impact: 0.18, status: 'NORMAL' },
            { factor: 'Session Hours', impact: 0.25, status: 'ELEVATED' }
          ]
        },
        timestamp: new Date().toISOString()
      };
    } else {
      MacroFatigueService.primeSessionForDemo(vehicleId, false);
      MacroFatigueService.primeSessionForDemo(targetUuid, false);
      payload = {
        vehicleId,
        plateNumber: vehicleId,
        driverId: 'c5a2b7eb-2877-46b9-a58d-164989375a70',
        driverName: 'Rajesh Kumar (Senior Pilot)',
        cognitiveHeadroom: {
          cognitiveHeadroomIndex: 0.825,
          headroomLevel: 'OPTIMAL',
          rawStage: 0,
          modulatedStage: 0,
          isSuppressed: false,
          recommendedIntervention: 'NONE',
          safetyVectorBreakdown: {
            ocularStrain: 0.08,
            oralStrain: 0.03,
            steeringStrain: 0.04,
            lateralKinematicStrain: 0.015
          },
          predicted_seconds_to_critical: null,
          forecast_confidence: 0.0,
          forecast_slope: null,
          forecast_active: false,
          forecast_tier: 'NONE',
          macroMfi: 0.08,
          macroState: 'INACTIVE',
          forecastTargetThreshold: 0.30,
          macroAdvisoryEmitted: false
        },
        recoveryState: {
          vehicleId,
          activeStage: 0,
          requiredRecoveryWindowSec: 3.2,
          observedAttentiveSec: 0.0,
          isRecovered: true
        },
        mlRisk: {
          riskProbability: 0.12,
          riskScorePct: 12.0,
          riskLevel: 'LOW',
          recommendedAction: 'Nominal Driving Parameters • Safe Operation',
          featureContributions: [
            { factor: 'Driver Fatigue (EAR)', impact: 0.04, status: 'NORMAL' },
            { factor: 'Cruising Speed', impact: 0.18, status: 'NORMAL' },
            { factor: 'Kinematic Maneuver', impact: 0.03, status: 'NORMAL' }
          ]
        },
        timestamp: new Date().toISOString()
      };
    }

    activeDemoPayload = payload;
    io.to('fleet-telemetry').emit('safety:state:update', payload);
    io.to(`vehicle-${vehicleId}`).emit('safety:state:update', payload);
    io.to(`vehicle-${targetUuid}`).emit('safety:state:update', { ...payload, vehicleId: targetUuid });

    return res.status(200).json({ success: true, mode, vehicleId });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to emit demo state: ' + error.message });
  }
});

export default router;
