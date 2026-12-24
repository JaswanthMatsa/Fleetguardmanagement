import { PrismaClient } from '@prisma/client';
import { emitSafetyAlert } from '../socket/telemetry.socket';
import { getHaversineDistanceMeters } from './osrm.service';

const prisma = new PrismaClient();

export type Point = [number, number]; // [lat, lng]
export interface Zone { id: string; name: string; polygon: Point[] }
interface Vehicle { vehicleId: string; driverId?: string; tripId?: string }

const OFF_ROUTE_M = 1000;
const BACK_ON_ROUTE_M = 500;

/** Ray casting: count how many edges a line running east from the point crosses. */
export const inPolygon = ([lat, lng]: Point, polygon: Point[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [aLat, aLng] = polygon[i];
    const [bLat, bLng] = polygon[j];
    if (aLat > lat !== bLat > lat && lng < ((bLng - aLng) * (lat - aLat)) / (bLat - aLat) + aLng) inside = !inside;
  }
  return inside;
};

/** Routes are densified to a point every 150 m or so, so the nearest point is close enough. */
export const metersFromRoute = ([lat, lng]: Point, route: Point[]) =>
  route.reduce((best, p) => Math.min(best, getHaversineDistanceMeters(lat, lng, p[0], p[1])), Infinity);

export class GeofenceService {
  private static zones: Zone[] = [];
  private static inside = new Map<string, Set<string>>();
  private static offRoute = new Set<string>();

  /** Reload after any change. An older database without the table simply has no zones. */
  public static async refresh() {
    const rows = await prisma.geofence.findMany({ orderBy: { createdAt: 'asc' } }).catch(() => {
      console.warn('[Geofence] Table missing. Run: npx prisma db push');
      return [];
    });
    this.zones = rows.map((r) => ({ id: r.id, name: r.name, polygon: JSON.parse(r.polygon) }));
    return this.zones;
  }

  /** Returns zones entered since the last call. The first sighting of a vehicle only sets the baseline. */
  public static entered(vehicleId: string, at: Point, zones = this.zones): Zone[] {
    const now = zones.filter((z) => inPolygon(at, z.polygon));
    const before = this.inside.get(vehicleId);
    this.inside.set(vehicleId, new Set(now.map((z) => z.id)));
    return before ? now.filter((z) => !before.has(z.id)) : [];
  }

  /** True once per departure; resets when the vehicle is back on its route. */
  public static leftRoute(vehicleId: string, at: Point, route: Point[]) {
    const away = metersFromRoute(at, route);
    if (away < BACK_ON_ROUTE_M) this.offRoute.delete(vehicleId);
    if (away <= OFF_ROUTE_M || this.offRoute.has(vehicleId)) return false;
    this.offRoute.add(vehicleId);
    return true;
  }

  public static check(v: Vehicle, at: Point, route?: Point[]) {
    for (const z of this.entered(v.vehicleId, at)) void this.record(v, at, 'ZONE_ENTRY', `Entered ${z.name}`);
    if (route && v.tripId && this.leftRoute(v.vehicleId, at, route)) void this.record(v, at, 'OFF_ROUTE', 'Left the planned route');
  }

  private static async record(v: Vehicle, [latitude, longitude]: Point, eventType: string, notes: string) {
    try {
      const ev = await prisma.driverSafetyEvent.create({
        data: { vehicleId: v.vehicleId, driverId: v.driverId || null, tripId: v.tripId || null, eventType, severity: 'WARNING', stage: 0, latitude, longitude, notes }
      });
      emitSafetyAlert({ id: ev.id, vehicleId: v.vehicleId, driverId: v.driverId, eventType, severity: 'WARNING', stage: 0, timestamp: ev.createdAt.toISOString(), message: notes });
    } catch (e: any) {
      console.warn(`[Geofence] Could not record ${eventType}: ${e.message}`);
    }
  }
}
