/**
 * The minute-ahead fatigue forecast.
 *
 * The safety engine already decides what is happening now. This asks a different question: will this driver's eyes
 * close in the next minute? It keeps two minutes of once-a-second readings per vehicle and sends them to the ML
 * service, which builds the features with the same code that trained the model.
 *
 * It never blocks the safety loop. A score arrives when it arrives, and alerts never wait for it.
 * Method and measured quality: docs/EXPERIMENTAL_RESULTS.md, study F.
 */
import axios from 'axios';
import { ENV } from '../config/env';

/** Readings a fitted truck can supply. The ML service knows this list too. */
const CHANNELS = ['blink_ms', 'blink_rate', 'perclos', 'ear', 'mar', 'yawn_rate', 'steer_reversals', 'steer_sd', 'speed', 'accel', 'rpm', 'engine_temp'] as const;
type Channel = (typeof CHANNELS)[number];

const WINDOW_S = 120;
const BASELINE_S = 1800;   // half an hour of a driver's own driving makes their usual
const REFRESH_MS = 2000;   // how often a vehicle's forecast is renewed
const STALE_MS = 15_000;
const RETRY_MS = 10_000;

export interface Forecast {
  /** Chance that the eyes close for a second or more within the next minute. Null when the camera saw too little. */
  probability: number | null;
  horizonSeconds: number;
  /** True when the model is sure enough for the warning to be acted on. */
  alarm: boolean;
  /** True when the camera saw too little of the window for the model to be worth anything. */
  unsure: boolean;
  /** Share of the window the camera actually saw. */
  seen: number;
  reasons: { factor: string; feature: string; impact: number; status: string }[];
  trainedOn: string;
  at: string;
}

export interface Sample {
  ear?: number; mar?: number; blinkMs?: number; blinkRate?: number; perclos?: number; yawn?: boolean;
  steerRate: number; speed: number; rpm: number; engineTemp: number; faceValid: boolean;
}

interface Second { [key: string]: number | null }
interface Lane { seconds: Second[]; bucket: Sample[]; bucketAt: number; baseline?: { middle: Record<string, number>; spread: Record<string, number> }; sum: Record<string, number[]>; driverId?: string; forecast?: Forecast; at: number; busy: boolean }

const http = axios.create({ baseURL: ENV.ML_SERVICE_URL });
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))); };
const quartiles = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]; return [at(0.5), at(0.75) - at(0.25)] as const; };

export class FatigueForecastService {
  private static lanes = new Map<string, Lane>();
  private static downUntil = 0;
  public static online = false;

  private static lane(vehicleId: string): Lane {
    let lane = this.lanes.get(vehicleId);
    if (!lane) this.lanes.set(vehicleId, (lane = { seconds: [], bucket: [], bucketAt: 0, sum: {}, at: 0, busy: false }));
    return lane;
  }

  /** A new trip, or a new driver in the cab: the old window says nothing about the new one. */
  public static reset(vehicleId: string, driverId?: string) {
    const lane = this.lane(vehicleId);
    if (lane.driverId === driverId) return;
    this.lanes.set(vehicleId, { seconds: [], bucket: [], bucketAt: 0, sum: {}, at: 0, busy: false, driverId, baseline: lane.driverId === driverId ? lane.baseline : undefined });
  }

  /** Called from the live loop with whatever this tick measured. Cheap: it only adds to a bucket. */
  public static add(vehicleId: string, sample: Sample, nowMs = Date.now()) {
    const lane = this.lane(vehicleId);
    const second = Math.floor(nowMs / 1000);
    if (lane.bucket.length && second !== lane.bucketAt) {   // not `lane.bucketAt &&`: second zero is falsy
      lane.seconds.push(this.close(lane));
      if (lane.seconds.length > WINDOW_S) lane.seconds.shift();
      lane.bucket = [];
    }
    lane.bucketAt = second;
    lane.bucket.push(sample);
  }

  /** Turn one second of ticks into one row, and keep it for the driver's own baseline. */
  private static close(lane: Lane): Second {
    const b = lane.bucket;
    const saw = b.filter((s) => s.faceValid);
    const row: Second = {
      ear: saw.length ? mean(saw.map((s) => s.ear ?? 0.3)) : null,
      mar: saw.length ? mean(saw.map((s) => s.mar ?? 0.14)) : null,
      blink_ms: saw.length ? mean(saw.map((s) => s.blinkMs ?? 180)) : null,
      blink_rate: saw.length ? mean(saw.map((s) => s.blinkRate ?? 15)) : null,
      perclos: saw.length ? mean(saw.map((s) => s.perclos ?? 0)) : null,
      yawn_rate: saw.length ? (saw.filter((s) => s.yawn).length / saw.length) * 60 : null,
      steer_reversals: b.length > 1 ? b.slice(1).filter((s, i) => Math.sign(s.steerRate) !== Math.sign(b[i].steerRate)).length : 0,
      steer_sd: sd(b.map((s) => s.steerRate)),
      speed: mean(b.map((s) => s.speed)),
      rpm: mean(b.map((s) => s.rpm)),
      engine_temp: mean(b.map((s) => s.engineTemp)),
      accel: 0
    };
    const last = lane.seconds.at(-1);
    row.accel = last && typeof last.speed === 'number' ? ((row.speed as number) - last.speed) / 3.6 : 0;
    for (const c of CHANNELS) {
      const v = row[c];
      if (typeof v === 'number' && Number.isFinite(v)) (lane.sum[c] ??= []).push(v);
      if (lane.sum[c]?.length > BASELINE_S) lane.sum[c].shift();
    }
    return row;
  }

  /** This driver's own usual, once there is half an hour of their driving. Until then the model uses none. */
  private static baseline(lane: Lane) {
    if (lane.baseline || (lane.sum.ear?.length ?? 0) < BASELINE_S) return lane.baseline;
    const middle: Record<string, number> = {}, spread: Record<string, number> = {};
    for (const c of CHANNELS) {
      if (!lane.sum[c]?.length) continue;
      const [m, iqr] = quartiles(lane.sum[c]);
      middle[c] = m;
      spread[c] = iqr > 1e-6 ? iqr : 1;
    }
    lane.baseline = { middle, spread };
    return lane.baseline;
  }

  /**
   * The newest forecast for this vehicle, or null. Never waits: it starts the next request in the background and
   * returns what it already has.
   */
  public static live(vehicleId: string, hoursDriven: number): Forecast | null {
    const lane = this.lane(vehicleId);
    const now = Date.now();
    if (lane.seconds.length >= WINDOW_S && !lane.busy && now - lane.at >= REFRESH_MS && now >= this.downUntil) {
      lane.busy = true;
      const channels = Object.fromEntries(CHANNELS.map((c) => [c, lane.seconds.map((s) => s[c])]));
      const body = { channels, start_hour: new Date().getHours() + new Date().getMinutes() / 60, hours_driven: hoursDriven, baseline: this.baseline(lane) ?? null };
      http.post('/forecast', body, { timeout: 3000 })
        .then(({ data }) => {
          this.online = true;
          lane.forecast = { probability: data.probability, horizonSeconds: data.horizon_s, alarm: data.alarm, unsure: data.unsure, seen: data.seen, reasons: data.reasons ?? [], trainedOn: data.trained_on, at: new Date().toISOString() };
          lane.at = Date.now();
        })
        .catch(() => { this.online = false; this.downUntil = Date.now() + RETRY_MS; })
        .finally(() => { lane.busy = false; });
    }
    return lane.forecast && now - lane.at < STALE_MS ? lane.forecast : null;
  }

  public static forget(vehicleId: string) {
    this.lanes.delete(vehicleId);
  }
}
