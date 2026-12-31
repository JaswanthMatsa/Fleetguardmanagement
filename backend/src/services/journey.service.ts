import axios from 'axios';
import { ENV } from '../config/env';
import { MlClient } from './ml.client';

/**
 * Everything the trip planner asks of the outside world: place names, roads, roadside facilities and weather.
 *
 * All four are free services run for everyone, so this is the only door to them. Answers are shared between users and
 * kept, identical questions wait for one answer, calls are spaced out, and each service has a ceiling per day well under
 * what its operators ask for. Nothing here is written to the database, and nothing is ever made up: when a service does
 * not answer, the caller is told so.
 */
export type Point = [number, number]; // latitude, longitude
export class Unavailable extends Error { status = 503; }

const AGENT = { 'User-Agent': 'FleetGuard-AI/1.0 (+https://github.com/JaswanthMatsa/Fleetguardmanagement)' };
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** Remembers answers, newest last, and lets people who ask the same thing at the same time share one request. */
class Memory {
  private kept = new Map<string, { until: number; value: unknown }>();
  private asking = new Map<string, Promise<unknown>>();
  constructor(private max: number, private ttl: number) {}
  async get<T>(key: string, ask: () => Promise<T>): Promise<T> {
    const hit = this.kept.get(key);
    if (hit && hit.until > Date.now()) return hit.value as T;
    const already = this.asking.get(key);
    if (already) return already as Promise<T>;
    const job = ask().then((value) => {
      this.kept.delete(key);
      this.kept.set(key, { until: Date.now() + this.ttl, value });
      if (this.kept.size > this.max) this.kept.delete(this.kept.keys().next().value!);
      return value;
    }).finally(() => this.asking.delete(key));
    this.asking.set(key, job);
    return job;
  }
}

/** One call at a time with a pause between, and a ceiling per day. */
export class Gate {
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private day = '';
  private used = 0;
  constructor(private pauseMs: number, private perDay: () => number, private queue = 12) {}
  run<T>(call: () => Promise<T>): Promise<T> {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.day) { this.day = today; this.used = 0; }
    if (this.used >= this.perDay() || this.waiting >= this.queue) return Promise.reject(new Unavailable('Busy right now. Try again later.'));
    this.used++;
    this.waiting++;
    const turn = this.last.then(call).finally(() => { this.waiting--; });
    this.last = turn.catch(() => {}).then(() => new Promise((r) => setTimeout(r, this.pauseMs)));
    return turn;
  }
}

const gates = {
  places: new Gate(120, () => 5000, 30),
  osrm: new Gate(1050, () => ENV.OSRM_DAILY_LIMIT),      // its rule: one a second at most, no heavy use
  ors: new Gate(1550, () => 1900),                       // free key: 40 a minute, 2,000 a day
  orsMatrix: new Gate(1550, () => 480),                  // free key: 500 a day
  facilities: new Gate(2000, () => ENV.OVERPASS_DAILY_LIMIT, 4), // guidance for an app: about 100 a day in all
  weather: new Gate(100, () => 5000, 30)                 // free for non-commercial use up to 10,000 a day
};
const memory = { places: new Memory(500, DAY), route: new Memory(80, 6 * HOUR), extra: new Memory(200, DAY), facilities: new Memory(120, 7 * DAY), weather: new Memory(200, 30 * MIN) };

const near = (p: Point, digits = 5) => p.map((n) => n.toFixed(digits)).join(',');
const lonLat = (p: Point) => `${p[1].toFixed(6)},${p[0].toFixed(6)}`;
const log = (what: string, e: any) => console.warn(`[Journey] ${what} failed: ${e?.response?.status ?? e?.code ?? e?.message}`);

// ---- places -------------------------------------------------------------------------------------------------------
export interface Place { name: string; detail: string; lat: number; lng: number }
const toPlace = (f: any): Place | null => {
  const p = f?.properties ?? {}, [lng, lat] = f?.geometry?.coordinates ?? [];
  const name = String(p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ')).trim();
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { name: name.slice(0, 80), detail: [...new Set([p.district, p.city, p.county, p.state].filter((x) => x && x !== name))].slice(-2).join(', ').slice(0, 90), lat, lng };
};
const INDIA = '68.1,6.5,97.4,35.7';
export const places = (q: string) => memory.places.get(`q:${q.toLowerCase()}`, () => gates.places.run(async () => {
  const { data } = await axios.get(`${ENV.PHOTON_URL}/api`, { params: { q, limit: 8, lang: 'en', bbox: INDIA }, timeout: 6000, headers: AGENT });
  const seen = new Set<string>();
  return ((data?.features ?? []) as any[]).filter((f) => f?.properties?.countrycode === undefined || f.properties.countrycode === 'IN').map(toPlace)
    .filter((p): p is Place => !!p && !seen.has(`${p.name}|${p.detail}`) && !!seen.add(`${p.name}|${p.detail}`)).slice(0, 6);
}));
export const placeAt = (at: Point) => memory.places.get(`at:${near(at, 3)}`, () => gates.places.run(async () => {
  const { data } = await axios.get(`${ENV.PHOTON_URL}/reverse`, { params: { lat: at[0], lon: at[1], lang: 'en' }, timeout: 6000, headers: AGENT });
  return toPlace(data?.features?.[0]);
}));

// ---- roads --------------------------------------------------------------------------------------------------------
export interface Route { line: Point[]; legs: { km: number; min: number }[]; km: number; min: number; credit: 'ors' | 'osrm' }

/** Fewer points, same road (Douglas-Peucker). Every point kept is one the road really has. */
export const simplify = (line: Point[], metres: number): Point[] => {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length), todo: [number, number][] = [[0, line.length - 1]];
  keep[0] = keep[line.length - 1] = 1;
  const cos = Math.cos((line[0][0] * Math.PI) / 180), limit = (metres / 111_320) ** 2;
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [ay, ax] = line[a], dx = (line[b][1] - ax) * cos, dy = line[b][0] - ay, len = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const x = (line[i][1] - ax) * cos, y = line[i][0] - ay, t = len ? Math.max(0, Math.min(1, (x * dx + y * dy) / len)) : 0;
      const d = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (at > 0 && far > limit) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
};
const finish = (lngLat: [number, number][], legs: { distance: number; duration: number }[], credit: Route['credit']): Route => {
  if (!lngLat?.length || !legs?.length) throw new Error('empty route');
  const out = legs.map((l) => ({ km: (l.distance ?? 0) / 1000, min: (l.duration ?? 0) / 60 }));
  const km = out.reduce((n, l) => n + l.km, 0);
  return { line: simplify(lngLat.map(([x, y]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5] as Point), Math.min(60, 8 + km / 25)), legs: out, km, min: out.reduce((n, l) => n + l.min, 0), credit };
};
const ors = (path: string, body: object, timeout: number) => axios.post(`${ENV.ORS_URL}${path}`, body, { timeout, headers: { ...AGENT, Authorization: ENV.ORS_API_KEY } });

export const route = (points: Point[]): Promise<Route> => memory.route.get(points.map((p) => near(p)).join(';'), async () => {
  let refused = false; // the service answered, and there is no road
  if (ENV.ORS_API_KEY) {
    try {
      const { data } = await gates.ors.run(() => ors('/v2/directions/driving-car/geojson', { coordinates: points.map(([a, b]) => [b, a]), instructions: true, radiuses: points.map(() => 5000) }, 15_000));
      const f = data.features[0];
      return finish(f.geometry.coordinates, f.properties.segments, 'ors');
    } catch (e: any) { refused = e?.response?.status === 404; log('openrouteservice', e); }
  }
  if (ENV.OSRM_BASE_URL) {
    try {
      const { data } = await gates.osrm.run(() => axios.get(`${ENV.OSRM_BASE_URL}/route/v1/driving/${points.map(lonLat).join(';')}`, { params: { overview: 'full', geometries: 'geojson', steps: false }, timeout: 15_000, headers: AGENT }));
      // It starts from the nearest road however far that is. From an island that would be another country.
      if (data.waypoints?.some((w: any) => w.distance > 10_000)) throw { response: { data: { code: 'NoSegment' } } };
      return finish(data.routes[0].geometry.coordinates, data.routes[0].legs, 'osrm');
    } catch (e: any) { refused ||= ['NoRoute', 'NoSegment'].includes(e?.response?.data?.code); log('OSRM', e); }
  }
  throw Object.assign(new Unavailable(refused ? 'No road connects these places' : 'Routes are not available right now. Try again in a minute.'), refused ? { status: 422 } : {});
});

/** Extra minutes for each place, against driving straight from `from` to `to`. It follows the carriageways, so a place across the divider costs its U-turn. */
export const detours = (from: Point, to: Point, stops: Point[]): Promise<(number | null)[]> =>
  memory.extra.get([from, to, ...stops].map((p) => near(p)).join(';'), async () => {
    const all = [from, to, ...stops];
    const read = (d: (number | null)[][]) => stops.map((_, i) => {
      const there = d[0][i + 2], back = d[i + 2][1], direct = d[0][1];
      return there == null || back == null || direct == null ? null : Math.max(0, Math.round((there + back - direct) / 60));
    });
    if (ENV.ORS_API_KEY) {
      try { return read((await gates.orsMatrix.run(() => ors('/v2/matrix/driving-car', { locations: all.map(([a, b]) => [b, a]), metrics: ['duration'] }, 10_000))).data.durations); } catch (e) { log('openrouteservice matrix', e); }
    }
    if (!ENV.OSRM_BASE_URL) throw new Unavailable('Not available');
    try {
      return read((await gates.osrm.run(() => axios.get(`${ENV.OSRM_BASE_URL}/table/v1/driving/${all.map(lonLat).join(';')}`, { params: { annotations: 'duration' }, timeout: 10_000, headers: AGENT }))).data.durations);
    } catch (e) { log('OSRM table', e); throw new Unavailable('Not available'); }
  });

// ---- roadside facilities ------------------------------------------------------------------------------------------
export type Kind = 'dhaba' | 'restaurant' | 'cafe' | 'stay' | 'fuel' | 'washroom' | 'rest' | 'parking';
export interface Facility { id: string; kind: Kind; name: string; lat: number; lng: number; hours: string | null; has: string[] }
const kindOf = (t: Record<string, string>): Kind | null => {
  if (t.amenity === 'fuel') return 'fuel';
  if (t.amenity === 'toilets') return 'washroom';
  if (t.highway === 'rest_area' || t.highway === 'services') return 'rest';
  if (/^(hotel|motel|guest_house)$/.test(t.tourism ?? '')) return 'stay';
  if (/^(restaurant|fast_food|food_court)$/.test(t.amenity ?? '')) return /\bdhaba\b|ढाबा|ਢਾਬਾ/i.test(`${t.name ?? ''} ${t['name:en'] ?? ''}`) ? 'dhaba' : 'restaurant';
  if (t.amenity === 'cafe') return 'cafe';
  if (t.amenity === 'parking') return 'parking';
  return null;
};
const yes = (v?: string) => !!v && !/^(no|none|private)$/.test(v);
/** Only what the map says is there. A missing tag means unknown, never "no". */
const amenities = (t: Record<string, string>): string[] => ([
  ['Washroom', t.amenity !== 'toilets' && yes(t.toilets)], ['Parking', yes(t.parking) && t.amenity !== 'parking'], ['Food', t.amenity === 'fuel' && (yes(t.restaurant) || yes(t.cafe))], ['Vegetarian', /^(yes|only)$/.test(t['diet:vegetarian'] ?? '')],
  ['Drinking water', yes(t.drinking_water)], ['Shower', yes(t.shower)], ['Wi-Fi', /^(wlan|yes|wifi)$/.test(t.internet_access ?? '')], ['Air conditioning', t.air_conditioning === 'yes'], ['Diesel', t['fuel:diesel'] === 'yes'], ['CNG', t['fuel:cng'] === 'yes'], ['EV charging', t['fuel:electricity'] === 'yes'], ['Wheelchair access', t.wheelchair === 'yes']
] as [string, boolean][]).filter(([, has]) => has).map(([name]) => name).slice(0, 4);
export const toFacility = (e: any): Facility | null => {
  const t = e?.tags ?? {}, kind = kindOf(t), lat = e?.lat ?? e?.center?.lat, lng = e?.lon ?? e?.center?.lon;
  const name = String(t['name:en'] ?? t.name ?? (kind === 'fuel' ? t.brand ?? t.operator : '') ?? '').trim().slice(0, 70);
  if (!kind || !Number.isFinite(lat) || !Number.isFinite(lng) || /^(private|no)$/.test(t.access ?? '') || (t.access === 'customers' && (kind === 'washroom' || kind === 'parking')) || t.disused === 'yes') return null;
  if (!name && !['washroom', 'rest', 'fuel'].includes(kind)) return null; // nowhere to send anyone
  return { id: `${e.type?.[0] ?? 'n'}${e.id}`, kind, name, lat, lng, hours: t.opening_hours ? String(t.opening_hours).slice(0, 80) : null, has: amenities(t) };
};

/** One question for all the breaks of a trip. Each path is the stretch of road around one break. */
export const facilities = async (paths: Point[][]): Promise<Facility[][]> => {
  if (!ENV.OVERPASS_URL) throw new Unavailable('Nearby places are not available right now');
  const lines = paths.map((p) => p.map((x) => near(x, 4)).join(','));
  return memory.facilities.get(lines.join('|'), async () => {
    const parts = lines.map((l) => {
      const a = `(around:900,${l})`;
      return `(nwr[amenity~"^(restaurant|fast_food|food_court|cafe|fuel|toilets)$"]${a};nwr[tourism~"^(hotel|motel|guest_house)$"]${a};nwr[highway~"^(rest_area|services)$"]${a};nwr[amenity=parking][name]${a};);out center 180;`;
    });
    // A marker between the groups, so that each answer can be told apart.
    const query = `[out:json][timeout:25];${parts.map((p, i) => `make group n=${i};out;${p}`).join('')}`;
    let data: any;
    try {
      ({ data } = await gates.facilities.run(() => axios.post(ENV.OVERPASS_URL, new URLSearchParams({ data: query }), { timeout: 30_000, headers: AGENT })));
      if (!Array.isArray(data?.elements) || /timed out|out of memory/i.test(data.remark ?? '')) throw new Error(data?.remark ?? 'unexpected answer');
    } catch (e) { log('Overpass', e); throw e instanceof Unavailable ? e : new Unavailable('Nearby places are not available right now'); }
    const groups: Facility[][] = paths.map(() => []);
    let at = 0;
    for (const e of data.elements) {
      if (e.type === 'group') { at = Number(e.tags?.n) || 0; continue; }
      const f = toFacility(e);
      if (f) groups[at]?.push(f);
    }
    return groups;
  });
};

// ---- weather ------------------------------------------------------------------------------------------------------
export interface Sky { temp: number; rainChance: number | null; rain: number; code: number; visibility: number | null; wind: number; day: boolean }
const REACH = 15 * DAY; // the forecast runs sixteen days, today included
/** The forecast for each place at the hour you get there. Null when that hour is out of reach. */
export const weather = (spots: { lat: number; lng: number; at: number }[]): Promise<(Sky | null)[]> => {
  const now = Date.now();
  const ok = spots.filter((s) => s.at > now - 2 * HOUR && s.at < now + REACH);
  if (!ok.length) return Promise.resolve(spots.map(() => null));
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const from = day(Math.min(...ok.map((s) => s.at))), to = day(Math.max(...ok.map((s) => s.at)) + HOUR);
  const at = [...new Set(ok.map((s) => `${s.lat.toFixed(1)},${s.lng.toFixed(1)}`))];
  return memory.weather.get(`${from}${to}${at.join(';')}`, () => gates.weather.run(async () => {
    const { data } = await axios.get(`${ENV.WEATHER_URL}/v1/forecast`, { timeout: 8000, headers: AGENT, params: {
      latitude: at.map((a) => a.split(',')[0]).join(','), longitude: at.map((a) => a.split(',')[1]).join(','), start_date: from, end_date: to, timeformat: 'unixtime', timezone: 'GMT',
      hourly: 'temperature_2m,precipitation_probability,precipitation,weather_code,visibility,wind_speed_10m,is_day' } });
    return (Array.isArray(data) ? data : [data]).map((d: any) => d.hourly);
  }).catch((e) => { log('Open-Meteo', e); throw e instanceof Unavailable ? e : new Unavailable('Weather is not available right now'); })).then((hours: any[]) => spots.map((s) => {
    const h = hours[at.indexOf(`${s.lat.toFixed(1)},${s.lng.toFixed(1)}`)], i = ok.includes(s) && h ? h.time.indexOf(Math.round(s.at / HOUR) * 3600) : -1;
    if (i < 0 || h.temperature_2m[i] == null || h.weather_code[i] == null) return null;
    return { temp: h.temperature_2m[i], rainChance: h.precipitation_probability?.[i] ?? null, rain: h.precipitation?.[i] ?? 0, code: h.weather_code[i], visibility: h.visibility?.[i] ?? null, wind: h.wind_speed_10m?.[i] ?? 0, day: h.is_day?.[i] !== 0 };
  }));
};

// ---- when to rest --------------------------------------------------------------------------------------------------
export interface Ask { departHour: number; slept: number; driven: number; driveMin: number; stops: { at: number; rest: number }[] }
export interface Rests { advice: 'ready' | 'care' | 'rest'; reasons: string[]; breaks: { at: number; rest: number; kind: 'break' | 'nap' | 'overnight'; stop?: number }[] }
/** Without the simulation, the plain rule every driver knows: twenty minutes, at least every two hours. */
export const plainRests = ({ slept, driven, driveMin, stops }: Ask): Rests => {
  const breaks: Rests['breaks'] = stops.map((s, stop) => ({ at: s.at, rest: s.rest, kind: 'break' as const, stop })).filter((s) => s.at > 0 && s.at < driveMin);
  for (let at = 120 - Math.min(60, driven * 15); at < driveMin - 30; at += 120) if (!breaks.some((b) => Math.abs(b.at - at) <= 45)) breaks.push({ at, rest: 20, kind: 'break' });
  const reasons = [...(slept < 6 ? ['sleep'] : []), ...(driven * 60 + driveMin > 480 ? ['hours'] : [])];
  return { advice: slept < 4 ? 'rest' : reasons.length ? 'care' : 'ready', reasons, breaks: breaks.sort((a, b) => a.at - b.at) };
};
export const rests = (a: Ask): Promise<Rests> => MlClient.journey({ depart_hour: a.departHour, slept: a.slept, driven: a.driven, drive_min: a.driveMin, stops: a.stops }).catch((e) => { log('Rest plan', e); return plainRests(a); });
