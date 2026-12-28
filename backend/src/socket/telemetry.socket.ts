import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { prisma } from '../lib/prisma';
import { ENV } from '../config/env';
import { verifyToken } from '../middleware/auth.middleware';
import { STAFF, VIEWERS } from '../middleware/rbac.middleware';
import { readingSchema, WebCameraService } from '../services/web-camera.service';
import { CoDriverService } from '../services/codriver.service';
import { AlertDispatchService } from '../services/alert-dispatch.service';

let ioInstance: Server | null = null;

export interface LiveTelemetryPayload {
  vehicleId: string;
  plateNumber: string;
  tripId?: string;
  driverId?: string;
  driverName?: string;
  driverSafetyScore?: number;
  originName?: string;
  destinationName?: string;
  status?: 'RUNNING' | 'PAUSED' | 'IDLE' | 'COMPLETED';
  isPaused?: boolean;
  latitude: number;
  longitude: number;
  speed: number; // km/h
  rpm: number;
  engineTemp: number; // °C
  fuelLevel: number; // %
  batteryVoltage: number; // V
  heading: number; // degrees
  timestamp: string;
  tripProgressPct: number;
}

export interface SafetyAlertPayload {
  id?: string;
  vehicleId?: string;
  driverId?: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  stage: number;
  earValue?: number;
  closureDuration?: number;
  timestamp: string;
  message?: string;
}

const FLEET_ROOM = 'fleet-telemetry';
const VISITOR_ROOM = 'visitors';

/** Vehicles a driver may watch: their assigned vehicle plus any trip in progress. */
const vehiclesForDriver = async (userId: string) => {
  const [vehicles, trips] = await Promise.all([
    prisma.vehicle.findMany({ where: { driver: { userId } }, select: { id: true } }),
    prisma.trip.findMany({ where: { driver: { userId }, status: 'IN_PROGRESS' }, select: { vehicleId: true } })
  ]);
  return [...new Set([...vehicles.map((v) => v.id), ...trips.map((t) => t.vehicleId)])];
};

export const setupSocketIO = (server: HttpServer): Server => {
  const io = new Server(server, { cors: { origin: ENV.FRONTEND_ORIGINS, methods: ['GET', 'POST'] }, maxHttpBufferSize: 100_000 });

  io.use((socket, next) => {
    try {
      socket.data.user = verifyToken(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const { id, role } = socket.data.user;

    if (VIEWERS.includes(role)) socket.join([VISITOR_ROOM, `user-${id}`]);
    if (STAFF.includes(role) || role === 'MEMBER') {
      let sent = 0, since = 0;
      socket.on('camera:reading', async (m: unknown, reply: unknown) => {
        const now = Date.now();
        if (now - since > 10_000) { since = now; sent = 0; }
        const r = ++sent <= 60 ? readingSchema.safeParse(m) : null;
        const { TelemetrySimulator } = await import('../services/telemetry.simulator');
        const truck = r?.success ? TelemetrySimulator.findState(r.data.vehicleId) : undefined;
        const used = !!truck && r!.success && socket.connected && WebCameraService.put(truck.vehicleId, { userId: id, socketId: socket.id, practice: role === 'MEMBER' }, r!.data);
        if (typeof reply === 'function') reply(used);
      });
      socket.on('camera:stop', () => WebCameraService.stop(socket.id));
      socket.on('disconnect', () => WebCameraService.stop(socket.id));
    }

    if (STAFF.includes(role)) {
      socket.join(FLEET_ROOM);
      // Made-up states are for local screenshots only. A public server shows what the engine really decided.
      if (ENV.NODE_ENV !== 'production') socket.on('demo:emit:safety:state', (assessment: any) => {
        io.to(FLEET_ROOM).to(`vehicle-${assessment?.vehicleId}`).emit('safety:state:update', assessment);
      });
    } else if (role === 'DRIVER') {
      // Registered before the lookup so a quick first message is not lost.
      const own = vehiclesForDriver(id).catch((): string[] => []);
      const mine = async (v: unknown) => typeof v === 'string' && (await own).includes(v);
      socket.on('codriver:ready', async (m: any) => {
        if ((await mine(m?.vehicleId)) && socket.connected) CoDriverService.setReady(m.vehicleId, socket.id, m.on === true);
      });
      socket.on('codriver:answer', async (m: any, reply: unknown) => {
        const ok = (await mine(m?.vehicleId)) && CoDriverService.answer(m.vehicleId, Number(m.id));
        if (typeof reply === 'function') reply(ok);
      });
      socket.on('disconnect', () => CoDriverService.screenGone(socket.id));
      socket.join((await own).map((v) => `vehicle-${v}`));
    }
  });

  ioInstance = io;
  return io;
};

export const getIO = (): Server | null => ioInstance;

/** Sends once to everyone watching the fleet or this vehicle. */
const emitForVehicle = (event: string, vehicleId: string | undefined, payload: unknown) => {
  if (!ioInstance) return;
  const staff = vehicleId ? ioInstance.to(FLEET_ROOM).to(`vehicle-${vehicleId}`) : ioInstance.to(FLEET_ROOM);
  // While someone's own face drives a truck's safety check, other visitors must not watch the result.
  const camera = vehicleId && event !== 'telemetry:update' ? WebCameraService.get(vehicleId) : null;
  staff.to(camera ? `user-${camera.userId}` : VISITOR_ROOM).emit(event, payload);
};
export const emitSafety = (event: 'safety:state:update' | 'stop:update', vehicleId: string, payload: unknown) => emitForVehicle(event, vehicleId, payload);

export const emitTelemetryUpdate = (telemetry: LiveTelemetryPayload) =>
  emitForVehicle('telemetry:update', telemetry.vehicleId, telemetry);

export const emitSafetyAlert = (alert: SafetyAlertPayload, dispatch = true) => {
  emitForVehicle('safety:alert', alert.vehicleId, alert);
  if (dispatch) AlertDispatchService.fromAlert(alert);
};
