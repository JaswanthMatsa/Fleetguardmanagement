import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';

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

export const setupSocketIO = (server: HttpServer): Server => {
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket: Socket) => {
    console.log(`[Socket.IO] Client connected: ${socket.id}`);

    // Join default room for real-time fleet telematics
    socket.join('fleet-telemetry');

    socket.on('join-room', (roomName: string) => {
      socket.join(roomName);
      console.log(`[Socket.IO] Client ${socket.id} joined room: ${roomName}`);
    });

    socket.on('demo:emit:safety:state', (assessment: any) => {
      io.to('fleet-telemetry').emit('safety:state:update', assessment);
      if (assessment.vehicleId) {
        io.to(`vehicle-${assessment.vehicleId}`).emit('safety:state:update', assessment);
      }
    });

    socket.on('leave-room', (roomName: string) => {
      socket.leave(roomName);
    });

    socket.on('disconnect', () => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
    });
  });

  ioInstance = io;
  return io;
};

export const getIO = (): Server | null => {
  return ioInstance;
};

export const emitTelemetryUpdate = (telemetry: LiveTelemetryPayload) => {
  if (ioInstance) {
    ioInstance.to('fleet-telemetry').emit('telemetry:update', telemetry);
    if (telemetry.vehicleId) {
      ioInstance.to(`vehicle-${telemetry.vehicleId}`).emit('telemetry:vehicle', telemetry);
    }
  }
};

export const emitSafetyAlert = (alert: SafetyAlertPayload) => {
  if (ioInstance) {
    ioInstance.to('fleet-telemetry').emit('safety:alert', alert);
    ioInstance.emit('safety:alert:global', alert);
  }
};
