import axios from 'axios';
import { prisma } from '../lib/prisma';
import { getIO, emitTelemetryUpdate, emitSafetyAlert, LiveTelemetryPayload } from '../socket/telemetry.socket';
import { OSRMService, PRESET_CORRIDORS, getHaversineDistanceMeters } from './osrm.service';
import { FullSafetyAssessment, InterventionEngine } from './intervention.engine';
import { SafetyMemoryService } from './safety-memory.service';
import { nearestIndex, SafeStopService } from './safe-stop.service';
import { SIM_SPREAD_MS, SIM_USUAL_MS, type BlinkFeed } from './blink.service';
import { BandService } from './band.service';
import { ForecastEngine } from './forecast.engine';
import { MacroFatigueService } from './macro-fatigue.service';
import { ENV } from '../config/env';
import { GeofenceService } from './geofence.service';
import { AlertDispatchService } from './alert-dispatch.service';
import { WebCameraService } from './web-camera.service';

export interface SimulatedVehicleState {
  vehicleId: string;
  plateNumber: string;
  driverId?: string;
  driverName?: string;
  driverSafetyScore?: number;
  tripId?: string;
  originName?: string;
  destinationName?: string;
  routeCoordinates: [number, number][]; // [lat, lng]
  currentSegmentIndex: number;
  segmentProgress: number; // 0.0 to 1.0
  speed: number; // km/h
  rpm: number;
  engineTemp: number; // °C
  fuelLevel: number; // %
  batteryVoltage: number; // V
  heading: number;
  targetSpeed: number;
  steerRate: number; // deg/s
  latAccel: number; // g
  simulatedEar: number;
  simulatedMar: number;
  scenarioMode?: 'NORMAL' | 'SCENARIO_A' | 'SCENARIO_B' | 'SCENARIO_C' | 'STORY';
  /** Offsets this vehicle's small variations so no two move in step. */
  phase?: number;
  simulatedStage?: number;
  simulatedBlinks?: BlinkFeed;
  scenarioStartTick?: number;
  /** While in the future, a real device owns this vehicle and the simulation leaves it alone. */
  liveUntilMs?: number;
  /** Whether the last safety cycle used the real camera. */
  onCamera?: string;
  practice?: boolean;
  lastSnapshotMs?: number;
  isPaused?: boolean;
  status?: 'RUNNING' | 'PAUSED' | 'IDLE' | 'COMPLETED';
}

export class TelemetrySimulator {
  private static intervalId: NodeJS.Timeout | null = null;
  private static simulatedVehicles: Map<string, SimulatedVehicleState> = new Map();
  private static isRunning = false;
  private static tickCount = 0;
  private static timeScale = 1;
  private static lastAlertEmitMs: Map<string, number> = new Map();
  private static isRefreshingAdas = false;
  private static liveAdasCache: {
    online: boolean;
    cameraActive: boolean;
    faceDetected: boolean;
    ear: number;
    mar: number;
    stage: number;
    closureDuration: number;
    pitch?: number;
    blinks?: BlinkFeed;
    updatedAt: number;
  } = {
    online: false,
    cameraActive: false,
    faceDetected: false,
    ear: 0.32,
    mar: 0.12,
    stage: 0,
    closureDuration: 0,
    updatedAt: 0
  };

  /** Blinks for a truck without a camera: longer as the scripted eyes droop. The one-minute demo plays them faster. */
  private static simulateBlinks(state: SimulatedVehicleState): BlinkFeed {
    const feed = (state.simulatedBlinks ??= { total: 0, recent: [] });
    const drowsy = Math.min(1, Math.max(0, (0.32 - state.simulatedEar) / 0.17));
    const count = state.scenarioMode === 'STORY' ? 3 : this.tickCount % 40 === 0 ? 1 : 0; // called every 5 ticks
    for (let i = 0; i < count; i++) {
      const noise = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
      feed.recent = [...feed.recent.slice(-29), Math.max(60, SIM_USUAL_MS + 160 * drowsy + noise * SIM_SPREAD_MS)];
      feed.total++;
    }
    return feed;
  }

  private static async refreshLiveAdasCache() {
    if (this.isRefreshingAdas) return;
    this.isRefreshingAdas = true;
    try {
      const resp = await axios.get(`${ENV.ADAS_SERVICE_URL}/status`, { timeout: 350 });
      const d = resp.data;
      if (d && d.edge_worker_status === 'online') {
        this.liveAdasCache = {
          online: true,
          cameraActive: Boolean(d.camera_active ?? d.camera_enabled ?? true),
          faceDetected: Boolean(d.face_detected ?? d.metrics?.faceDetected ?? false),
          ear: Number(d.ear ?? d.metrics?.ear ?? 0.32),
          mar: Number(d.mar ?? 0.14),
          stage: Number(d.current_stage ?? d.metrics?.adasStage ?? 0),
          closureDuration: Number(d.closure_duration ?? d.metrics?.closureDuration ?? 0),
          pitch: Number.isFinite(d.pitch) ? Number(d.pitch) : undefined,
          blinks: Number.isFinite(d.blinks?.total) && Array.isArray(d.blinks.recent) ? { total: d.blinks.total, recent: d.blinks.recent.map(Number).filter(Number.isFinite) } : undefined,
          updatedAt: Date.now()
        };
        return;
      }
    } catch {
      // Edge worker unreachable
    } finally {
      this.isRefreshingAdas = false;
    }
    this.liveAdasCache.online = false;
  }

  private static calculateHeading(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const y = Math.sin(dLon) * Math.cos(lat2 * (Math.PI / 180));
    const x =
      Math.cos(lat1 * (Math.PI / 180)) * Math.sin(lat2 * (Math.PI / 180)) -
      Math.sin(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.cos(dLon);
    const brng = Math.atan2(y, x) * (180 / Math.PI);
    return (brng + 360) % 360;
  }

  public static async initVehicles() {
    try {
      const activeTrips = await prisma.trip.findMany({
        where: { status: 'IN_PROGRESS' },
        include: {
          vehicle: true,
          driver: {
            include: {
              user: { select: { name: true } }
            }
          }
        }
      });

      const allVehicles = await prisma.vehicle.findMany({
        orderBy: { createdAt: 'asc' },
        include: {
          driver: {
            include: {
              user: { select: { name: true } }
            }
          }
        }
      });

      // Default to first preset corridor if none specified
      const defaultCorridor = PRESET_CORRIDORS[0];
      const defaultRoute = await OSRMService.getRoute(
        defaultCorridor.originLat,
        defaultCorridor.originLng,
        defaultCorridor.destLat,
        defaultCorridor.destLng
      );

      for (const [i, v] of allVehicles.entries()) {
        const cruise = [80, 66, 73, 61][i % 4];
        const trip = activeTrips.find((t) => t.vehicleId === v.id);
        let coords: [number, number][] = [];
        let originName = defaultCorridor.originName;
        let destinationName = defaultCorridor.destinationName;
        let tripId: string | undefined = undefined;
        let driverId: string | undefined = v.driverId || undefined;
        let driverName: string | undefined = v.driver?.user?.name || undefined;
        let driverSafetyScore: number | undefined = v.driver?.safetyRating || 95.0;

        if (trip) {
          tripId = trip.id;
          originName = trip.origin || defaultCorridor.originName;
          destinationName = trip.destination || defaultCorridor.destinationName;
          if (trip.driverId) {
            driverId = trip.driverId;
            driverName = trip.driver?.user?.name || driverName;
            driverSafetyScore = trip.driver?.safetyRating || driverSafetyScore;
          }
          try {
            coords = JSON.parse(trip.routeGeometry);
          } catch {
            coords = defaultRoute.coordinates;
          }
        } else {
          coords = defaultRoute.coordinates;
        }

        const validCoords = coords && coords.length > 1 ? coords : defaultRoute.coordinates;
        const initSegment = trip ? Math.min(validCoords.length - 2, Math.floor(validCoords.length * [0.25, 0.55, 0.12, 0.7][i % 4])) : 0;

        const state: SimulatedVehicleState = {
          vehicleId: v.id,
          plateNumber: v.plateNumber,
          driverId,
          driverName: driverName || undefined,
          driverSafetyScore: driverSafetyScore || 95.0,
          tripId,
          originName,
          destinationName,
          routeCoordinates: validCoords,
          currentSegmentIndex: initSegment,
          segmentProgress: 0.0,
          speed: cruise,
          targetSpeed: cruise,
          phase: i * 17,
          rpm: 2150,
          engineTemp: 89.0,
          fuelLevel: v.fuelLevel || 84.0,
          batteryVoltage: 24.2,
          heading: 330.0,
          steerRate: 1.5,
          latAccel: 0.05,
          simulatedEar: 0.32,
          simulatedMar: 0.12,
          isPaused: false,
          status: 'RUNNING'
        };

        // Key by both vehicle ID and plateNumber
        this.simulatedVehicles.set(v.id, state);
        this.simulatedVehicles.set(v.plateNumber, state);
      }

      console.log(`[TelemetrySimulator] Initialized ${allVehicles.length} simulated vehicles with turn-by-turn road geometry.`);
    } catch (err) {
      console.warn('[TelemetrySimulator] Could not load vehicles from DB during init:', err);
    }
  }

  public static async start() {
    if (this.isRunning) return;
    this.isRunning = true;

    await this.initVehicles();

    console.log('[TelemetrySimulator] Starting 10Hz High-Fidelity Telematics Loop with Cognitive Kinematics...');

    this.intervalId = setInterval(() => {
      this.tick();
    }, 100); // 100ms = 10Hz
  }

  private static tick() {
    if (ENV.SIM_PAUSE_WHEN_IDLE && !getIO()?.engine.clientsCount) return;
    this.tickCount++;
    if (this.tickCount % 5 === 0) {
      this.refreshLiveAdasCache().catch(() => {});
    }
    const processedStates = new Set<SimulatedVehicleState>();
    let liveCameraAssigned = false;

    for (const state of this.simulatedVehicles.values()) {
      if (processedStates.has(state)) continue;
      processedStates.add(state);

      if (state.liveUntilMs && state.liveUntilMs > Date.now()) continue;

      const coords = state.routeCoordinates;
      if (!coords || coords.length < 2) continue;

      // If paused or completed, halt progress
      if (state.isPaused || state.status === 'PAUSED' || state.status === 'COMPLETED' || state.status === 'IDLE') {
        state.speed = Math.max(0, state.speed - 2.5); // Decelerate smoothly to 0
        state.rpm = state.speed > 0 ? 900 + (state.speed / 100) * 800 : 750; // Idle RPM
        state.steerRate = 0.2;
        state.latAccel = 0.01;
      } else {
        // Active motion: accelerate/decelerate towards targetSpeed
        const phase = state.phase ?? 0;
        const traffic = !state.scenarioMode || state.scenarioMode === 'NORMAL' ? Math.sin(this.tickCount * 0.01 + phase) * 4 : 0;
        state.speed += (state.targetSpeed + traffic - state.speed) * 0.04;
        state.speed = Math.max(0, Math.min(120, state.speed));

        // Physical Haversine Distance Stepping (scaled by demo timeScale)
        // 100ms tick -> delta distance in meters = (speed in km/h * 1000 / 3600) * 0.1 * timeScale
        let remainingDistance = (state.speed / 36.0) * this.timeScale;

        while (remainingDistance > 0 && state.currentSegmentIndex < coords.length - 1) {
          const pA = coords[state.currentSegmentIndex];
          const pB = coords[state.currentSegmentIndex + 1];
          const segLength = getHaversineDistanceMeters(pA[0], pA[1], pB[0], pB[1]);

          if (segLength < 0.05) {
            // Degenerate/identical point, advance to next
            state.currentSegmentIndex++;
            state.segmentProgress = 0.0;
            continue;
          }

          const distLeftInSeg = (1.0 - state.segmentProgress) * segLength;

          if (remainingDistance < distLeftInSeg) {
            state.segmentProgress += remainingDistance / segLength;
            remainingDistance = 0;
          } else {
            remainingDistance -= distLeftInSeg;
            state.currentSegmentIndex++;
            state.segmentProgress = 0.0;
          }
        }

        // If destination reached, finalize trip
        if (state.currentSegmentIndex >= coords.length - 1) {
          state.currentSegmentIndex = coords.length - 1;
          state.segmentProgress = 0.0;
          state.status = 'COMPLETED';
          state.speed = 0.0;
          state.rpm = 750;
        }

        // Deterministic Demo Scenarios Handling
        if (state.scenarioMode && state.scenarioMode !== 'NORMAL' && state.scenarioStartTick) {
          const elapsedTicks = this.tickCount - state.scenarioStartTick;
          const elapsedSec = elapsedTicks / 10.0;

          if (state.scenarioMode === 'SCENARIO_A') {
            const earDecline = Math.min(0.14, (elapsedSec / 60.0) * 0.14);
            state.simulatedEar = Math.max(0.18, 0.32 - earDecline);
            state.simulatedMar = 0.12 + Math.min(0.18, (elapsedSec / 60.0) * 0.18);
            state.steerRate = 1.2 + Math.sin(this.tickCount * 0.1) * 0.4;
            state.latAccel = 0.03;
          } else if (state.scenarioMode === 'SCENARIO_B') {
            state.simulatedEar = 0.23;
            state.simulatedMar = 0.16;
            if (elapsedSec < 12.0) {
              state.steerRate = 22.5 + Math.sin(this.tickCount * 0.4) * 3.5;
              state.latAccel = 0.28 + Math.cos(this.tickCount * 0.2) * 0.04;
            } else {
              state.steerRate = 1.0;
              state.latAccel = 0.03;
            }
          } else if (state.scenarioMode === 'SCENARIO_C') {
            state.simulatedEar = 0.33;
            state.simulatedMar = 0.12;
            state.steerRate = 1.2;
            state.latAccel = 0.03;
          } else if (state.scenarioMode === 'STORY') {
            // Only the driver's face is scripted. The forecast, warning, alarm and recovery are the engine's own.
            const ramp = (from: number, to: number) => Math.min(1, Math.max(0, (elapsedSec - from) / (to - from)));
            const drowsy = ramp(8, 30) - ramp(38, 44);
            state.simulatedEar = 0.32 - 0.17 * drowsy;
            state.simulatedMar = 0.12 + 0.3 * drowsy;
            state.simulatedStage = elapsedSec >= 34 && elapsedSec < 38 ? 3 : elapsedSec >= 31 && elapsedSec < 34 ? 2 : 0;
            state.steerRate = 1.5 + Math.random();
            state.latAccel = 0.05;
            if (elapsedSec >= 60) this.triggerScenario('NORMAL', state.vehicleId);
          }
        } else {
          // Normal background variation
          state.steerRate = Math.abs(Math.sin(this.tickCount * 0.2 + phase)) * 4.5 + (Math.random() * 1.5);
          state.latAccel = (state.speed / 100.0) * 0.06 + Math.abs(Math.sin(this.tickCount * 0.1 + phase)) * 0.04;
        }

        const baseRpm = 1400 + (state.speed / 100) * 1200;
        state.rpm = Math.round(baseRpm + (Math.sin(this.tickCount * 0.3) * 60));
      }

      // Compute exact current latitude, longitude and heading along the road segment
      let currentLat: number;
      let currentLng: number;
      let heading: number;

      if (state.currentSegmentIndex >= coords.length - 1) {
        const dest = coords[coords.length - 1];
        currentLat = dest[0];
        currentLng = dest[1];
        if (coords.length >= 2) {
          const prev = coords[coords.length - 2];
          heading = this.calculateHeading(prev[0], prev[1], dest[0], dest[1]);
        } else {
          heading = state.heading;
        }
      } else {
        const p1 = coords[state.currentSegmentIndex];
        const p2 = coords[state.currentSegmentIndex + 1];
        currentLat = p1[0] + (p2[0] - p1[0]) * state.segmentProgress;
        currentLng = p1[1] + (p2[1] - p1[1]) * state.segmentProgress;
        heading = this.calculateHeading(p1[0], p1[1], p2[0], p2[1]);
      }
      state.heading = Math.round(heading);

      const targetTemp = 88 + (state.speed / 100) * 8;
      state.engineTemp += (targetTemp - state.engineTemp) * 0.005;
      state.engineTemp = Math.round(state.engineTemp * 10) / 10;

      state.fuelLevel = Math.max(5.0, state.fuelLevel - 0.001);
      state.batteryVoltage = Math.round((24.2 + Math.sin(this.tickCount * 0.1) * 0.2) * 10) / 10;

      const totalSegments = Math.max(1, coords.length - 1);
      const tripProgressPct = Math.min(
        100,
        Math.max(0, Math.round(((state.currentSegmentIndex + state.segmentProgress) / totalSegments) * 1000) / 10)
      );

      const payload: LiveTelemetryPayload = {
        vehicleId: state.vehicleId,
        plateNumber: state.plateNumber,
        tripId: state.tripId,
        driverId: state.driverId,
        driverName: state.driverName,
        driverSafetyScore: state.driverSafetyScore,
        originName: state.originName,
        destinationName: state.destinationName,
        status: state.status || (state.isPaused ? 'PAUSED' : 'RUNNING'),
        isPaused: !!state.isPaused,
        latitude: parseFloat(currentLat.toFixed(6)),
        longitude: parseFloat(currentLng.toFixed(6)),
        speed: parseFloat(state.speed.toFixed(1)),
        rpm: state.rpm,
        engineTemp: state.engineTemp,
        fuelLevel: parseFloat(state.fuelLevel.toFixed(2)),
        batteryVoltage: state.batteryVoltage,
        heading: Math.round(state.heading),
        timestamp: new Date().toISOString(),
        tripProgressPct
      };

      // Broadcast 10Hz telemetry
      if (this.tickCount % ENV.BROADCAST_EVERY === 0) emitTelemetryUpdate(payload);
      if (this.tickCount % 5 === 0) GeofenceService.check(state, [payload.latitude, payload.longitude]);

      // Periodic Closed-Loop Safety Assessment (every 500ms = 5 ticks; ONLY when actively RUNNING and not paused)
      const isVehicleActivelyRunning =
        !state.isPaused && state.status !== 'PAUSED' && state.status !== 'COMPLETED' && state.status !== 'IDLE';

      if (this.tickCount % 10 === 0) BandService.tick(state.vehicleId, isVehicleActivelyRunning ? Math.min(1, Math.max(0, (0.32 - state.simulatedEar) / 0.17)) : 0);

      if (isVehicleActivelyRunning && this.tickCount % 5 === 0) {
        const canBindLiveCamera =
          !liveCameraAssigned &&
          (!state.scenarioMode || state.scenarioMode === 'NORMAL') &&
          this.liveAdasCache.online &&
          this.liveAdasCache.cameraActive &&
          Date.now() - this.liveAdasCache.updatedAt < 2500;

        if (canBindLiveCamera) {
          liveCameraAssigned = true;
        }
        // A camera in someone's browser comes first: they chose this truck.
        const web = !state.scenarioMode || state.scenarioMode === 'NORMAL' ? WebCameraService.get(state.vehicleId) : null;
        const camera = web ?? (canBindLiveCamera ? this.liveAdasCache : null);
        const practiceBy = web?.practice ? web.userId : undefined;
        state.practice = !!practiceBy;

        const activeEar = camera ? camera.ear : state.simulatedEar;
        const activeMar = camera ? camera.mar : state.simulatedMar;
        const activeRawStage = camera ? camera.stage : state.scenarioMode === 'STORY' ? state.simulatedStage ?? 0 : 0;

        if (camera) this.reportClosure(state, payload, camera, !!practiceBy);
        this.switchCamera(state, web ? web.socketId : camera ? 'cab' : '');

        InterventionEngine.processSafetyCycle(
          state.vehicleId,
          practiceBy ? undefined : state.driverId,
          activeEar,
          activeMar,
          state.steerRate,
          state.latAccel,
          activeRawStage,
          state.speed,
          practiceBy ? undefined : state.tripId,
          undefined,
          undefined,
          !camera || camera.faceDetected,
          camera ? { ...camera, practiceBy } : { blinks: this.simulateBlinks(state), simulated: true }
        )
          .then((a) => this.afterCycle(state, payload, a, state.currentSegmentIndex))
          .catch(() => {});
      }

      // Save periodic DB snapshot every 10 seconds
      if (this.tickCount % 100 === 0 && state.tripId && isVehicleActivelyRunning) {
        prisma.vehicleTelemetry.create({
          data: {
            vehicleId: state.vehicleId,
            tripId: state.tripId,
            latitude: payload.latitude,
            longitude: payload.longitude,
            speed: payload.speed,
            rpm: payload.rpm,
            engineTemp: payload.engineTemp,
            batteryVoltage: payload.batteryVoltage,
            fuelLevel: payload.fuelLevel,
            heading: payload.heading,
            steerRate: state.steerRate,
            latAccel: state.latAccel,
            timestamp: new Date()
          }
        }).catch(() => {});
      }
    }
  }

  /**
   * Finds state by vehicle ID or plateNumber
   */
  /** The camera saw a long eye closure: tell everyone and keep a record. */
  private static reportClosure(state: SimulatedVehicleState, payload: LiveTelemetryPayload, camera: { stage: number; ear: number; closureDuration: number }, practice: boolean) {
    const { stage, ear } = camera;
    if (stage < 2) return;
    const lastAlert = this.lastAlertEmitMs.get(state.vehicleId) || 0;
    if (Date.now() - lastAlert > 6000) {
      this.lastAlertEmitMs.set(state.vehicleId, Date.now());
      const severity = stage >= 3 ? 'CRITICAL' : 'WARNING';
      const eventType = stage >= 3 ? 'MICRO_SLEEP' : 'DROWSINESS';
      emitSafetyAlert({
        vehicleId: state.vehicleId,
        driverId: state.driverId,
        eventType,
        severity,
        stage: stage,
        earValue: ear,
        closureDuration: camera.closureDuration,
        timestamp: new Date().toISOString(),
        message: `Live ADAS ${eventType} detected (EAR ${ear.toFixed(2)})`
      }, !practice);
      if (practice) return;
      prisma.driverSafetyEvent
        .create({
          data: {
            vehicleId: state.vehicleId,
            driverId: state.driverId || null,
            tripId: state.tripId || null,
            eventType,
            severity,
            stage: stage,
            earValue: ear,
            closureDuration: camera.closureDuration,
            latitude: payload.latitude,
            longitude: payload.longitude
          }
        })
        .catch(() => {});
    }
  }

  /** Real and simulated faces must not share one "usual", so start again when the source changes. */
  private static switchCamera(state: SimulatedVehicleState, onCamera: string) {
    if (state.onCamera !== undefined && state.onCamera !== onCamera) MacroFatigueService.resetMacro(state.vehicleId);
    state.onCamera = onCamera;
  }

  private static afterCycle(state: SimulatedVehicleState, payload: LiveTelemetryPayload, a: FullSafetyAssessment, routeIndex: number) {
    const rehearsal = state.scenarioMode === 'STORY' || !!state.practice; // must not text, email or record anything
    if (a.coDriver?.missed) this.reportNoAnswer(state, payload, rehearsal);
    if (!rehearsal) AlertDispatchService.fromAssessment(a, state.plateNumber, state.driverName);
    if (state.status === 'COMPLETED' || state.isPaused) return;
    SafeStopService.update(state, routeIndex, a.cognitiveHeadroom.recommendedIntervention !== 'NONE', rehearsal);
  }

  private static reportNoAnswer(state: SimulatedVehicleState, at: LiveTelemetryPayload, rehearsal: boolean) {
    const event = { vehicleId: state.vehicleId, driverId: state.driverId, eventType: 'NO_RESPONSE', severity: 'CRITICAL' as const, stage: 3 };
    emitSafetyAlert({ ...event, timestamp: new Date().toISOString(), message: `${state.driverName ?? 'Driver'} (${state.plateNumber}) did not answer the co-driver` }, !rehearsal);
    if (rehearsal) return;
    prisma.driverSafetyEvent
      .create({ data: { ...event, driverId: state.driverId || null, tripId: state.tripId || null, latitude: at.latitude, longitude: at.longitude } })
      .catch((e) => console.warn('No-answer event not saved:', e.message));
  }

  public static isDriving(driverId: string) {
    return [...this.simulatedVehicles.values()].some((s) => s.driverId === driverId && !s.isPaused && (s.status ?? 'RUNNING') === 'RUNNING');
  }

  public static findState(vehicleIdOrPlate: string): SimulatedVehicleState | undefined {
    return this.simulatedVehicles.get(vehicleIdOrPlate);
  }

  /**
   * Starts or restarts a simulated trip for a vehicle with either a preset corridor or custom origin/destination coordinates
   */
  public static async startTrip(options: {
    vehicleIdOrPlate: string;
    driverId?: string;
    corridorId?: string;
    originLat?: number;
    originLng?: number;
    originName?: string;
    destLat?: number;
    destLng?: number;
    destinationName?: string;
    speed?: number;
  }) {
    const {
      vehicleIdOrPlate,
      driverId,
      corridorId,
      originLat: customOrigLat,
      originLng: customOrigLng,
      originName: customOrigName,
      destLat: customDestLat,
      destLng: customDestLng,
      destinationName: customDestName,
      speed = 80
    } = options;
    let state = this.findState(vehicleIdOrPlate);

    const vehicle = await prisma.vehicle.findFirst({
      where: {
        OR: [{ id: vehicleIdOrPlate }, { plateNumber: vehicleIdOrPlate }]
      },
      include: { driver: { include: { user: true } } }
    });

    if (!vehicle) {
      throw new Error(`Vehicle ${vehicleIdOrPlate} not found in database.`);
    }

    // Determine Driver
    let targetDriverId = driverId || vehicle.driverId || undefined;
    let driverName: string | undefined;
    let driverSafetyScore = 95.0;

    if (targetDriverId) {
      const driver = await prisma.driver.findUnique({
        where: { id: targetDriverId },
        include: { user: true }
      });
      if (driver) {
        driverName = driver.user?.name || undefined;
        driverSafetyScore = driver.safetyRating || 95.0;
      }
    }

    // Determine Origin & Destination Coordinates
    let originLat: number;
    let originLng: number;
    let originName: string;
    let destLat: number;
    let destLng: number;
    let destinationName: string;

    if (customOrigLat !== undefined && customOrigLng !== undefined && customDestLat !== undefined && customDestLng !== undefined) {
      originLat = customOrigLat;
      originLng = customOrigLng;
      originName = customOrigName || 'Origin Logistics Terminal';
      destLat = customDestLat;
      destLng = customDestLng;
      destinationName = customDestName || 'Destination Cargo Hub';
    } else {
      const corridor = PRESET_CORRIDORS.find((c) => c.id === corridorId) || PRESET_CORRIDORS[0];
      originLat = corridor.originLat;
      originLng = corridor.originLng;
      originName = corridor.originName;
      destLat = corridor.destLat;
      destLng = corridor.destLng;
      destinationName = corridor.destinationName;
    }

    const route = await OSRMService.getRoute(
      originLat,
      originLng,
      destLat,
      destLng
    );

    // Create / Update active trip record in database
    let tripRecord;
    try {
      // Complete any existing in-progress trips for this vehicle
      await prisma.trip.updateMany({
        where: { vehicleId: vehicle.id, status: 'IN_PROGRESS' },
        data: { status: 'COMPLETED', completedAt: new Date() }
      });

      tripRecord = await prisma.trip.create({
        data: {
          vehicleId: vehicle.id,
          driverId: targetDriverId || vehicle.driverId || 'placeholder-driver',
          origin: originName,
          destination: destinationName,
          originLatitude: originLat,
          originLongitude: originLng,
          destinationLatitude: destLat,
          destinationLongitude: destLng,
          routeGeometry: JSON.stringify(route.coordinates),
          distance: route.distanceKm,
          estimatedDuration: route.durationHours,
          status: 'IN_PROGRESS',
          startedAt: new Date()
        }
      });
    } catch (e) {
      console.warn('[TelemetrySimulator] Could not record trip in DB:', e);
    }

    if (!state) {
      state = {
        vehicleId: vehicle.id,
        plateNumber: vehicle.plateNumber,
        routeCoordinates: route.coordinates,
        currentSegmentIndex: 0,
        segmentProgress: 0.0,
        speed: speed,
        targetSpeed: speed,
        rpm: 2100,
        engineTemp: 88.5,
        fuelLevel: vehicle.fuelLevel || 85.0,
        batteryVoltage: 24.2,
        heading: 330.0,
        steerRate: 1.2,
        latAccel: 0.04,
        simulatedEar: 0.32,
        simulatedMar: 0.12
      };
      this.simulatedVehicles.set(vehicle.id, state);
      this.simulatedVehicles.set(vehicle.plateNumber, state);
    }

    state.driverId = targetDriverId;
    state.driverName = driverName;
    state.driverSafetyScore = driverSafetyScore;
    state.tripId = tripRecord?.id;
    state.originName = originName;
    state.destinationName = destinationName;
    state.routeCoordinates = route.coordinates;
    state.currentSegmentIndex = 0;
    state.segmentProgress = 0.0;
    state.targetSpeed = speed;
    state.speed = speed;
    SafetyMemoryService.startSession(targetDriverId);
    SafeStopService.clear(state.vehicleId);
    state.isPaused = false;
    state.status = 'RUNNING';

    console.log(`[TelemetrySimulator] Started Trip on ${vehicle.plateNumber} (${originName} → ${destinationName}, Driver: ${driverName}, Speed: ${speed} km/h)`);
    return state;
  }

  /**
   * Pauses simulation for a vehicle
   */
  public static pauseSimulation(vehicleIdOrPlate: string) {
    const state = this.findState(vehicleIdOrPlate);
    if (state) {
      state.isPaused = true;
      state.status = 'PAUSED';
      state.scenarioMode = 'NORMAL';
      console.log(`[TelemetrySimulator] Paused simulation for ${vehicleIdOrPlate}`);
      return true;
    }
    return false;
  }

  /**
   * Resumes simulation for a vehicle
   */
  public static resumeSimulation(vehicleIdOrPlate: string) {
    const state = this.findState(vehicleIdOrPlate);
    if (state) {
      state.isPaused = false;
      state.status = 'RUNNING';
      console.log(`[TelemetrySimulator] Resumed simulation for ${vehicleIdOrPlate}`);
      return true;
    }
    return false;
  }

  /**
   * Cleanly ends/stops the simulated trip
   */
  public static async stopTrip(vehicleIdOrPlate: string) {
    const state = this.findState(vehicleIdOrPlate);
    if (state) {
      state.isPaused = true;
      state.status = 'COMPLETED';
      state.scenarioMode = 'NORMAL';
      state.simulatedEar = 0.32;
      state.simulatedMar = 0.12;
      state.speed = 0;
      state.rpm = 700;

      if (state.tripId) {
        try {
          await prisma.trip.update({
            where: { id: state.tripId },
            data: { status: 'COMPLETED', completedAt: new Date() }
          });
        } catch (e) {
          console.warn('[TelemetrySimulator] Could not mark trip COMPLETED in DB:', e);
        }
      }
      console.log(`[TelemetrySimulator] Stopped trip for ${vehicleIdOrPlate}`);
      MacroFatigueService.resetMacro(state.vehicleId);
      SafeStopService.clear(state.vehicleId);
      return true;
    }
    return false;
  }

  /**
   * Adjusts target speed for a running vehicle simulation
   */
  public static setSpeed(vehicleIdOrPlate: string, speed: number) {
    const state = this.findState(vehicleIdOrPlate);
    if (state) {
      state.targetSpeed = Math.max(20, Math.min(120, speed));
      console.log(`[TelemetrySimulator] Adjusted target speed to ${state.targetSpeed} km/h for ${vehicleIdOrPlate}`);
      return true;
    }
    return false;
  }

  /**
   * Triggers a repeatable deterministic demo scenario on a vehicle.
   */
  public static triggerScenario(
    scenario: 'SCENARIO_A' | 'SCENARIO_B' | 'SCENARIO_C' | 'STORY' | 'NORMAL',
    vehicleId?: string
  ) {
    for (const [vId, state] of this.simulatedVehicles.entries()) {
      if (!vehicleId || vId === vehicleId || state.plateNumber === vehicleId) {
        state.scenarioMode = scenario;
        state.scenarioStartTick = this.tickCount;
        state.simulatedStage = 0;

        if (scenario === 'NORMAL') {
          state.simulatedEar = 0.32;
          state.simulatedMar = 0.14;
        } else if (scenario === 'STORY') {
          ForecastEngine.resetForecast(state.vehicleId); // same start every time
        } else if (scenario === 'SCENARIO_A') {
          state.simulatedEar = 0.32;
          state.simulatedMar = 0.12;
        } else if (scenario === 'SCENARIO_B') {
          state.simulatedEar = 0.23;
          state.simulatedMar = 0.16;
        } else if (scenario === 'SCENARIO_C') {
          state.simulatedEar = 0.33;
          state.simulatedMar = 0.12;
        }
      }
    }
    console.log(`[TelemetrySimulator] Triggered Demo ${scenario} for ${vehicleId || 'all vehicles'}`);
  }

  public static setTimeScale(scale: number) {
    const clamped = Math.max(1, Math.min(100, Math.round(scale)));
    this.timeScale = clamped;
    console.log(`[TelemetrySimulator] Time-scale set to ${clamped}x`);
    return clamped;
  }

  public static getTimeScale(): number {
    return this.timeScale;
  }

  public static async ingestLiveGps(
    vehicleIdOrPlate: string,
    gps: {
      latitude: number;
      longitude: number;
      speed?: number;
      heading?: number;
      steerRate?: number;
      latAccel?: number;
      rpm?: number;
      engineTemp?: number;
      fuelLevel?: number;
      batteryVoltage?: number;
    }
  ) {
    const state = this.findState(vehicleIdOrPlate);
    if (!state) return null;

    const speed = gps.speed !== undefined ? Math.max(0, Math.min(140, gps.speed)) : state.speed;
    const heading = gps.heading !== undefined ? gps.heading : state.heading;
    const steerRate = gps.steerRate !== undefined ? gps.steerRate : state.steerRate;
    const latAccel = gps.latAccel !== undefined ? gps.latAccel : state.latAccel;

    state.speed = speed;
    state.heading = Math.round(heading);
    state.steerRate = steerRate;
    state.latAccel = latAccel;
    state.rpm = gps.rpm ?? Math.round(1400 + (speed / 100) * 1200);
    state.engineTemp = gps.engineTemp ?? state.engineTemp;
    state.fuelLevel = gps.fuelLevel ?? state.fuelLevel;
    state.batteryVoltage = gps.batteryVoltage ?? state.batteryVoltage;
    state.liveUntilMs = Date.now() + 15000;

    const payload: LiveTelemetryPayload = {
      vehicleId: state.vehicleId,
      plateNumber: state.plateNumber,
      tripId: state.tripId,
      driverId: state.driverId,
      driverName: state.driverName,
      driverSafetyScore: state.driverSafetyScore,
      originName: state.originName,
      destinationName: state.destinationName,
      status: 'RUNNING',
      isPaused: false,
      latitude: parseFloat(gps.latitude.toFixed(6)),
      longitude: parseFloat(gps.longitude.toFixed(6)),
      speed: parseFloat(speed.toFixed(1)),
      rpm: state.rpm,
      engineTemp: state.engineTemp,
      fuelLevel: parseFloat(state.fuelLevel.toFixed(2)),
      batteryVoltage: state.batteryVoltage,
      heading: Math.round(heading),
      timestamp: new Date().toISOString(),
      tripProgressPct: Math.round((state.currentSegmentIndex / Math.max(1, state.routeCoordinates.length - 1)) * 1000) / 10
    };

    emitTelemetryUpdate(payload);
    // Only a real device can leave the route; the simulation always follows it.
    GeofenceService.check(state, [payload.latitude, payload.longitude], state.routeCoordinates);

    if (Date.now() - (state.lastSnapshotMs ?? 0) >= 10000) {
      state.lastSnapshotMs = Date.now();
      await prisma.vehicleTelemetry.create({
        data: {
          vehicleId: state.vehicleId,
          tripId: state.tripId || null,
          latitude: payload.latitude,
          longitude: payload.longitude,
          speed: payload.speed,
          rpm: payload.rpm,
          engineTemp: payload.engineTemp,
          batteryVoltage: payload.batteryVoltage,
          fuelLevel: payload.fuelLevel,
          heading: payload.heading,
          steerRate,
          latAccel
        }
      });
    }

    // A real truck on the road. Someone only trying the app must never stand in for its driver.
    const web = WebCameraService.get(state.vehicleId), cab = this.liveAdasCache;
    const cam = web && !web.practice ? web : cab.online && cab.cameraActive && Date.now() - cab.updatedAt < 2500 ? cab : null;
    state.practice = false;
    if (cam) this.reportClosure(state, payload, cam, false);
    this.switchCamera(state, cam === web && web ? web.socketId : cam ? 'cab' : '');
    const assessment = await InterventionEngine.processSafetyCycle(
      state.vehicleId,
      state.driverId,
      cam ? cam.ear : state.simulatedEar,
      cam ? cam.mar : state.simulatedMar,
      steerRate,
      latAccel,
      cam ? cam.stage : 0,
      speed,
      state.tripId,
      undefined,
      undefined,
      !cam || cam.faceDetected,
      cam ?? undefined
    );
    this.afterCycle(state, payload, assessment, nearestIndex([payload.latitude, payload.longitude], state.routeCoordinates));

    return payload;
  }

  public static updateDriverBio(vehicleId: string, ear: number, mar = 0.15) {
    const v = this.findState(vehicleId);
    if (v) {
      v.simulatedEar = ear;
      v.simulatedMar = mar;
    }
  }

  public static stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
  }

  public static getVehicleState(vehicleId: string) {
    return this.findState(vehicleId);
  }
}

