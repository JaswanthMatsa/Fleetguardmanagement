import axios from 'axios';
import { ENV } from '../config/env';
import { INDIAN_CITIES } from '../data/indian-cities';
import { getHaversineDistanceMeters } from './osrm.service';
import { getIO } from '../socket/telemetry.socket';

/**
 * Where can a tired driver stop next? Rest areas and fuel stations ahead on the route from OpenStreetMap,
 * or the next town if the map service cannot be reached.
 */
export type StopKind = 'REST' | 'FUEL' | 'TOWN';
export interface Stop { name: string; kind: StopKind; latitude: number; longitude: number; index: number }
type Point = [number, number];

const LOOK_KM = 50;       // how far ahead to search the map
const SAMPLE_KM = 2;
const NEAR_M = 800;       // from the road
const MIN_KM = 1;         // closer than this is too late to slow down for
const TOWN_KM = 200;
const TOWN_NEAR_M = 8000;
const RETRY_MS = 60_000;

const km = (a: Point, b: Point) => getHaversineDistanceMeters(a[0], a[1], b[0], b[1]) / 1000;
export const kmAlong = (route: Point[], from: number, to: number) => {
  let sum = 0;
  for (let i = Math.max(0, from); i < Math.min(to, route.length - 1); i++) sum += km(route[i], route[i + 1]);
  return sum;
};
export const nearestIndex = (at: Point, route: Point[]) => {
  let best = 0, min = Infinity;
  route.forEach((p, i) => { const d = km(at, p); if (d < min) { min = d; best = i; } });
  return best;
};

/** The first place ahead that is close to the road. */
export const pick = (places: Omit<Stop, 'index'>[], route: Point[], from: number, aheadKm: number, nearM: number): Stop | null => {
  let along = 0, found: { stop: Stop; off: number } | null = null;
  const best = new Map<Omit<Stop, 'index'>, { index: number; along: number; off: number }>();
  for (let i = from; i < route.length && along <= aheadKm; i++) {
    if (i > from) along += km(route[i - 1], route[i]);
    for (const p of places) {
      const off = km(route[i], [p.latitude, p.longitude]) * 1000;
      if (off <= nearM && off < (best.get(p)?.off ?? Infinity)) best.set(p, { index: i, along, off });
    }
  }
  let first = Infinity;
  for (const [p, b] of best) if (b.along >= MIN_KM && b.along < first) { first = b.along; found = { stop: { ...p, index: b.index }, off: b.off }; }
  return found?.stop ?? null;
};

const ahead = (route: Point[], from: number) => {
  const out: Point[] = [route[from]];
  let along = 0, last = 0;
  for (let i = from + 1; i < route.length && along < LOOK_KM; i++) {
    along += km(route[i - 1], route[i]);
    if (along - last >= SAMPLE_KM) { out.push(route[i]); last = along; }
  }
  return out;
};

const fromMap = async (route: Point[], from: number): Promise<Stop | null> => {
  if (!ENV.OVERPASS_URL) return null;
  const line = ahead(route, from).map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(',');
  // Samples are 2 km apart, so search wide enough to cover the gaps and filter precisely afterwards.
  const near = `(around:1300,${line})`;
  const query = `[out:json][timeout:8];(nwr[highway=rest_area]${near};nwr[highway=services]${near};nwr[amenity=fuel]${near};);out center 200;`;
  const { data } = await axios.post(ENV.OVERPASS_URL, new URLSearchParams({ data: query }), { timeout: 10_000, headers: { 'User-Agent': 'fleet-safety-app' } });
  const places = (data?.elements ?? []).map((e: any) => ({
    name: String(e.tags?.name ?? e.tags?.brand ?? '').slice(0, 60), kind: (e.tags?.amenity === 'fuel' ? 'FUEL' : 'REST') as StopKind,
    latitude: e.lat ?? e.center?.lat, longitude: e.lon ?? e.center?.lon
  })).filter((p: any) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  return pick(places, route, from, LOOK_KM, NEAR_M);
};
const TOWNS = INDIAN_CITIES.map((c) => ({ name: c.name, kind: 'TOWN' as const, latitude: c.lat, longitude: c.lng }));

export const findStop = async (route: Point[], from: number): Promise<Stop | null> => {
  const real = await fromMap(route, from).catch((e) => { console.warn(`[SafeStop] Map service failed: ${e.response?.status ?? e.code ?? e.message}`); return null; });
  return real ?? pick(TOWNS, route, from, TOWN_KM, TOWN_NEAR_M);
};

interface Plan { trip: string; stop: Stop | null; busy: boolean; triedAt: number; rehearsal: boolean }
interface Truck { vehicleId: string; tripId?: string; routeCoordinates: Point[] }

export class SafeStopService {
  private static plans = new Map<string, Plan>();

  private static send(vehicleId: string, stop: (Omit<Stop, 'index'> & { km: number }) | null) {
    getIO()?.to('fleet-telemetry').to(`vehicle-${vehicleId}`).emit('stop:update', { vehicleId, stop });
  }

  /** Called after every safety decision. A suggestion stays until it is passed or the trip ends. */
  static update(v: Truck, index: number, tired: boolean, rehearsal = false, now = Date.now()) {
    const trip = v.tripId ?? '';
    let p = this.plans.get(v.vehicleId);
    if (p && (p.trip !== trip || (p.rehearsal && !rehearsal) || (p.stop && index >= p.stop.index))) { this.clear(v.vehicleId); p = undefined; }
    if (!p && tired) {
      p = { trip, stop: null, busy: false, triedAt: 0, rehearsal };
      this.plans.set(v.vehicleId, p);
    }
    if (!p) return;
    if (p.stop) {
      const { index: at, ...place } = p.stop;
      this.send(v.vehicleId, { ...place, km: Math.round(kmAlong(v.routeCoordinates, index, at) * 10) / 10 });
    } else if (tired && !p.busy && now - p.triedAt > RETRY_MS) {
      const plan = p;
      plan.busy = true;
      plan.triedAt = now;
      void findStop(v.routeCoordinates, index).then((s) => { plan.stop = s; }).finally(() => { plan.busy = false; });
    }
  }

  static clear(vehicleId: string) {
    if (this.plans.delete(vehicleId)) this.send(vehicleId, null);
  }
}
