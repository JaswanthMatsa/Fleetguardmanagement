import { useEffect, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from './backend';
import { signOut } from '../services/api';
import { VIEWERS } from './roles';

export interface Telemetry {
  vehicleId: string;
  plateNumber: string;
  tripId?: string;
  driverId?: string;
  driverName?: string;
  originName?: string;
  destinationName?: string;
  status?: 'RUNNING' | 'PAUSED' | 'IDLE' | 'COMPLETED';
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

export interface Alert {
  vehicleId?: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  stage: number;
  timestamp: string;
}

export interface Headroom {
  cognitiveHeadroomIndex: number;
  headroomLevel: 'OPTIMAL' | 'MODERATE' | 'LOW' | 'CRITICAL_STRAIN';
  rawStage: number;
  isSuppressed: boolean;
  recommendedIntervention: string;
  safetyVectorBreakdown?: {
    ocularStrain: number;
    oralStrain: number;
    steeringStrain: number;
    lateralKinematicStrain: number;
  };
  predicted_seconds_to_critical?: number | null;
  forecast_active?: boolean;
  forecast_tier?: string;
  forecast_delayed?: boolean;
  recent_ch_i_history?: { timestamp: number; chI: number }[];
  macroMfi?: number;
  macroState?: string;
  forecastTargetThreshold?: number;
}

export interface Factor {
  factor: string;
  impact: number;
  feature?: string;
}

export interface Band { heartRate: number | null; usual: number | null; still: boolean; worn: boolean; battery: number | null; simulated: boolean; agrees: boolean; buzz: 'short' | 'long' | null }

export interface CoDriver { state: 'asking' | 'answered' | 'no_answer'; id: number; secondsLeft: number; answeredSec: number | null; quiet: boolean }

export interface Blinks { state: 'learning' | 'usual' | 'slow'; learned: number; need: number; ms: number | null; usualMs: number | null; closeness?: number; simulated?: boolean }
export interface Stop { name: string; kind: 'REST' | 'FUEL' | 'TOWN'; latitude: number; longitude: number; km: number }

/** Minute-ahead chance that the driver's eyes close. Null until the camera has watched for two minutes. */
export interface Forecast {
  probability: number | null;
  horizonSeconds: number;
  alarm: boolean;
  unsure: boolean;
  seen: number;
  reasons: Factor[];
  trainedOn: string;
  at: string;
}

export interface Safety {
  blinks?: Blinks | null;
  forecast?: Forecast | null;
  coDriver?: CoDriver | null;
  band?: Band | null;
  vehicleId: string;
  cognitiveHeadroom: Headroom;
  recoveryState: { requiredRecoveryWindowSec: number; observedAttentiveSec: number; isRecovered: boolean; activeStage: number };
  mlRisk: { source?: 'model' | 'formula'; baseValue?: number | null; riskScorePct: number; riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'; featureContributions: Factor[] };
}

interface State {
  connected: boolean;
  telemetry: Record<string, Telemetry>; // by vehicle id
  safety: Record<string, Safety>;
  alert: Alert | null; // latest, any vehicle
  alerts: Record<string, Alert>; // latest per vehicle, so one truck never hides another's
  stops: Record<string, Stop | null>; // where to rest next, by vehicle id
}

/** One socket for the whole app. Updates arrive at 10 Hz per vehicle and are flushed to React 5 times a second. */
let state: State = { connected: false, telemetry: {}, safety: {}, alert: null, alerts: {}, stops: {} };
let pending: State = state;
let timer: number | undefined;
let socket: Socket | null = null;
let users = 0;
const listeners = new Set<() => void>();

const update = (patch: Partial<State>) => {
  pending = { ...pending, ...patch };
  timer ??= window.setTimeout(() => {
    timer = undefined;
    state = pending;
    listeners.forEach((l) => l());
  }, 200);
};

const connect = () => {
  socket = io(SOCKET_URL, {
    auth: (cb) => cb({ token: localStorage.getItem('token') }),
    transports: ['websocket', 'polling']
  });
  socket.on('connect', () => update({ connected: true }));
  socket.on('disconnect', () => update({ connected: false }));
  socket.on('connect_error', (e) => {
    update({ connected: false });
    if (e.message === 'unauthorized') signOut();
  });
  socket.on('telemetry:update', (t: Telemetry) => update({ telemetry: { ...pending.telemetry, [t.vehicleId]: t } }));
  socket.on('safety:state:update', (s: Safety) => {
    // Demo states are keyed by plate rather than id.
    const id = Object.values(pending.telemetry).find((t) => t.plateNumber === s.vehicleId)?.vehicleId ?? s.vehicleId;
    update({ safety: { ...pending.safety, [id]: s } });
  });
  socket.on('stop:update', (m: { vehicleId: string; stop: Stop | null }) => update({ stops: { ...pending.stops, [m.vehicleId]: m.stop } }));
  socket.on('safety:alert', (alert: Alert) =>
    update({ alert, alerts: alert.vehicleId ? { ...pending.alerts, [alert.vehicleId]: alert } : pending.alerts }));
};

/** Tells the server this cab screen can be heard, so it may ask questions. */
export const cabReady = (vehicleId: string, on: boolean) => { if (socket?.connected) socket.emit('codriver:ready', { vehicleId, on }); };
export const cabAnswer = (vehicleId: string, id: number, done: (ok: boolean) => void) => { if (socket?.connected) socket.emit('codriver:answer', { vehicleId, id }, done); };

/** Eye readings from this browser's camera, for one truck. `done` hears whether the server used them. */
export const sendReading = (vehicleId: string, r: { face: boolean; ear: number; mar: number; stage: number; closure: number; blinks: { total: number; recent: number[] } }, done: (used: boolean) => void) => {
  if (socket?.connected) socket.volatile.emit('camera:reading', { vehicleId, ...r }, done);
};
export const stopReadings = () => { if (socket?.connected) socket.emit('camera:stop'); };

/** Visitors who left the tab in the background do not need live data, and a free server has little to give. */
const restWhenHidden = () => {
  if (!VIEWERS.some((r) => localStorage.getItem('user')?.includes(`"${r}"`))) return () => {};
  let rest: number | undefined;
  const change = () => { clearTimeout(rest); if (document.hidden) rest = window.setTimeout(() => socket?.disconnect(), 60_000); else if (socket && !socket.connected) socket.connect(); };
  document.addEventListener('visibilitychange', change);
  return () => { clearTimeout(rest); document.removeEventListener('visibilitychange', change); };
};

/** Mounted once by the signed-in layout. */
export const useLiveConnection = () =>
  useEffect(() => {
    if (users++ === 0) connect();
    const awake = restWhenHidden();
    return () => {
      awake();
      if (--users === 0) {
        socket?.disconnect();
        socket = null;
        pending = { connected: false, telemetry: {}, safety: {}, alert: null, alerts: {}, stops: {} };
        update({});
      }
    };
  }, []);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useLive = () => useSyncExternalStore(subscribe, () => state);

/** Live data for one vehicle, by plate or id. Undefined until the server has sent something. */
export const useVehicleLive = (key?: string) => {
  const { connected, telemetry, safety, alerts, stops } = useLive();
  const t = Object.values(telemetry).find((x) => x.plateNumber === key || x.vehicleId === key);
  const id = t?.vehicleId;
  return {
    connected,
    telemetry: t,
    safety: id ? safety[id] : undefined,
    alert: (id && alerts[id]) || null,
    stop: (id && stops[id]) || null
  };
};
