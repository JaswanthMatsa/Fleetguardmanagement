import { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

export interface TelemetryData {
  vehicleId: string;
  plateNumber: string;
  tripId?: string;
  status?: 'RUNNING' | 'PAUSED' | 'IDLE' | 'COMPLETED';
  isPaused?: boolean;
  latitude: number;
  longitude: number;
  speed: number;
  rpm: number;
  engineTemp: number;
  fuelLevel: number;
  batteryVoltage: number;
  heading: number;
  timestamp: string;
  tripProgressPct: number;
}

export interface SafetyAlert {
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

export const useSocketTelemetry = (targetVehicleId?: string) => {
  const [connected, setConnected] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<TelemetryData>({
    vehicleId: targetVehicleId || 'KA-01-EQ-9821',
    plateNumber: 'KA-01-EQ-9821',
    latitude: 14.4667,
    longitude: 75.9167,
    speed: 78.4,
    rpm: 2150,
    engineTemp: 89.2,
    fuelLevel: 84.5,
    batteryVoltage: 24.3,
    heading: 330,
    timestamp: new Date().toISOString(),
    tripProgressPct: 38.5
  });

  const [alerts, setAlerts] = useState<SafetyAlert[]>([]);
  const [latestAlert, setLatestAlert] = useState<SafetyAlert | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    // Use the configured API host, or the Vite proxy on the current origin.
    const socket = io(import.meta.env.VITE_BACKEND_URL || window.location.origin, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('join-room', 'fleet-telemetry');
      if (targetVehicleId) {
        socket.emit('join-room', `vehicle-${targetVehicleId}`);
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('telemetry:update', (data: TelemetryData) => {
      if (!targetVehicleId || data.vehicleId === targetVehicleId || data.plateNumber === targetVehicleId) {
        setTelemetry(data);
        if (data.isPaused || data.status === 'PAUSED' || data.status === 'COMPLETED' || data.status === 'IDLE') {
          setLatestAlert(null);
        }
      }
    });

    socket.on('safety:alert', (alert: SafetyAlert) => {
      if (!targetVehicleId || !alert.vehicleId || alert.vehicleId === targetVehicleId) {
        setLatestAlert(alert);
        setAlerts((prev) => [alert, ...prev.slice(0, 19)]);
      }
    });

    socket.on('safety:alert:global', (alert: SafetyAlert) => {
      if (!targetVehicleId || !alert.vehicleId || alert.vehicleId === targetVehicleId) {
        setLatestAlert(alert);
        setAlerts((prev) => [alert, ...prev.slice(0, 19)]);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [targetVehicleId]);

  return {
    connected,
    telemetry,
    alerts,
    latestAlert
  };
};

export default useSocketTelemetry;
