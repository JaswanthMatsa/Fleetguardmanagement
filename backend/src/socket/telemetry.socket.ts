import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { ENV } from '../config/env';
import { verifyToken } from '../middleware/auth.middleware';
import { STAFF } from '../middleware/rbac.middleware';
import { AlertDispatchService } from '../services/alert-dispatch.service';

const prisma = new PrismaClient();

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

/** Vehicles a driver may watch: their assigned vehicle plus any trip in progress. */
const vehiclesForDriver = async (userId: string) => {
  const [vehicles, trips] = await Promise.all([
    prisma.vehicle.findMany({ where: { driver: { userId } }, select: { id: true } }),
    prisma.trip.findMany({ where: { driver: { userId }, status: 'IN_PROGRESS' }, select: { vehicleId: true } })
  ]);
  return [...new Set([...vehicles.map((v) => v.id), ...trips.map((t) => t.vehicleId)])];
};

export const setupSocketIO = (server: HttpServer): Server => {
  const io = new Server(server, { cors: { origin: ENV.FRONTEND_ORIGINS, methods: ['GET', 'POST'] } });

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

    if (STAFF.includes(role)) {
      socket.join(FLEET_ROOM);
      socket.on('demo:emit:safety:state', (assessment: any) => {
        io.to(FLEET_ROOM).to(`vehicle-${assessment?.vehicleId}`).emit('safety:state:update', assessment);
      });
    } else if (role === 'DRIVER') {
      const ids = await vehiclesForDriver(id).catch(() => []);
      socket.join(ids.map((v) => `vehicle-${v}`));
    }
  });

  ioInstance = io;
  return io;
};

export const getIO = (): Server | null => ioInstance;

/** Sends once to everyone watching the fleet or this vehicle. */
const emitForVehicle = (event: string, vehicleId: string | undefined, payload: unknown) => {
  if (!ioInstance) return;
  const target = vehicleId ? ioInstance.to(FLEET_ROOM).to(`vehicle-${vehicleId}`) : ioInstance.to(FLEET_ROOM);
  target.emit(event, payload);
};

export const emitTelemetryUpdate = (telemetry: LiveTelemetryPayload) =>
  emitForVehicle('telemetry:update', telemetry.vehicleId, telemetry);

export const emitSafetyAlert = (alert: SafetyAlertPayload) => {
  emitForVehicle('safety:alert', alert.vehicleId, alert);
  AlertDispatchService.fromAlert(alert);
};
