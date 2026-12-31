import { useSyncExternalStore } from 'react';
import api, { errorText } from '../services/api';
import { setHelper, type Reply } from './assistant';
import { INDIAN_CITIES } from '../data/indian-cities';
import { t } from './i18n';
import { openAt } from './opening';

/**
 * One planned journey, held in memory for this visit. Nothing about where somebody goes or how they slept is saved.
 *
 * The server supplies roads, places, weather and the rest plan. Everything drawn from them (arrival times, where on the
 * road a break falls, which places suit it) is worked out here, so choosing a stop asks for as little as possible.
 */
export type Point = [number, number];
export interface Place { name: string; detail: string; lat: number; lng: number }
export type Kind = 'dhaba' | 'restaurant' | 'cafe' | 'stay' | 'fuel' | 'washroom' | 'rest' | 'parking';
export type Group = 'food' | 'stay' | 'fuel' | 'washroom' | 'rest';
export const GROUP: Record<Kind, Group> = { dhaba: 'food', restaurant: 'food', cafe: 'food', stay: 'stay', fuel: 'fuel', washroom: 'washroom', rest: 'rest', parking: 'rest' };
export const GROUPS: [Group, string][] = [['food', 'Food'], ['stay', 'Stay'], ['fuel', 'Petrol'], ['washroom', 'Washroom'], ['rest', 'Parking']];
export const KIND_NAME: Record<Kind, string> = { dhaba: 'Dhaba', restaurant: 'Restaurant', cafe: 'Cafe', stay: 'Hotel', fuel: 'Petrol pump', washroom: 'Public washroom', rest: 'Rest area', parking: 'Parking area' };

interface Raw { id: string; kind: Kind; name: string; lat: number; lng: number; hours: string | null; has: string[] }
export interface Facility extends Raw { off: number; km: number; extra?: number | null; open: boolean | null }
export interface Sky { temp: number; rainChance: number | null; rain: number; code: number; visibility: number | null; wind: number; day: boolean }
interface Route { line: Point[]; legs: { km: number; min: number }[]; km: number; min: number; credit: 'ors' | 'osrm' }
interface Rests { advice: 'ready' | 'care' | 'rest'; reasons: ('sleep' | 'hours' | 'night')[]; breaks: { at: number; rest: number; kind: 'break' | 'nap' | 'overnight'; stop?: number }[] }
/** Something the traveller decided: a place to stop at, or how long a break lasts. */
interface Pin { id: string; point: Point; rest: number; place: Facility | null }
export interface Stop { id: string; pin?: string; at: number; km: number; point: Point; rest: number; kind: 'break' | 'nap' | 'overnight'; place: Facility | null; arrive: number }
export interface Form { from: Place | null; to: Place | null; departAt: string; slept: number; driven: number }
interface Plan { route: Route; along: number[]; rests: Rests; stops: Stop[]; depart: number; arrive: number; rest: number }
interface State {
  form: Form; plan: Plan | null; busy: boolean; error: string;
  pins: Pin[]; pool: { near: Point; items: Raw[] }[]; looking: boolean; lost: boolean;
  passed: string[]; extra: Record<string, number | null>; off: Group[];
  sky: Record<string, Sky | null>; skyLost: boolean;
  selected: string | null; focus: string | null;
  aim: number;                       // goes up when the map should move to the chosen stop
}

const two = (n: number) => String(n).padStart(2, '0');
export const localInput = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
const nextHalfHour = () => new Date(Math.ceil((Date.now() + 15 * 60_000) / 1_800_000) * 1_800_000);
const blank = (): State => ({
  form: { from: null, to: null, departAt: localInput(nextHalfHour()), slept: 7, driven: 0 }, plan: null, busy: false, error: '',
  pins: [], pool: [], looking: false, lost: false, passed: [], extra: {}, off: [], sky: {}, skyLost: false, selected: null, focus: null, aim: 0
});

let state = blank();
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useJourney = () => useSyncExternalStore(subscribe, () => state);
export const journeyNow = () => state;

// ---- the road as a ruler --------------------------------------------------------------------------------------------
const RAD = Math.PI / 180;
export const kmBetween = (a: Point, b: Point) => {
  const h = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
/** Kilometres from the start at each point of the line, stretched to the length the router gave. */
const measure = (line: Point[], km: number) => {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + kmBetween(line[i - 1], line[i]));
  const k = out[out.length - 1] ? km / out[out.length - 1] : 1;
  return out.map((x) => x * k);
};
const indexAt = (along: number[], km: number) => {
  let a = 0, b = along.length - 1;
  while (a < b) { const m = (a + b) >> 1; if (along[m] < km) a = m + 1; else b = m; }
  return a;
};
const pointAt = (line: Point[], along: number[], km: number): Point => {
  const i = Math.max(1, indexAt(along, km)), [a, b] = [line[i - 1], line[i]], span = along[i] - along[i - 1];
  const f = span ? Math.min(1, Math.max(0, (km - along[i - 1]) / span)) : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
};
/** How far along the road a place is, and how far from it in metres. */
const onRoad = (p: Point, line: Point[], along: number[], from = 0, to = Infinity) => {
  const cos = Math.cos(p[0] * RAD);
  let best = Infinity, km = 0;
  for (let i = Math.max(1, indexAt(along, from)); i < line.length && along[i - 1] <= to; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const dx = (b[1] - a[1]) * cos, dy = b[0] - a[0], x = (p[1] - a[1]) * cos, y = p[0] - a[0], len = dx * dx + dy * dy;
    const f = len ? Math.min(1, Math.max(0, (x * dx + y * dy) / len)) : 0, d = (x - f * dx) ** 2 + (y - f * dy) ** 2;
    if (d < best) { best = d; km = along[i - 1] + (along[i] - along[i - 1]) * f; }
  }
  return { km, off: Math.sqrt(best) * 111_320 };
};
/** Each leg has its own pace, so minutes and kilometres are converted leg by leg. */
const convert = (legs: Route['legs'], value: number, from: 'km' | 'min', to: 'km' | 'min') => {
  let a = 0, b = 0;
  for (const l of legs) { if (value <= a + l[from] && l[from] > 0) return b + ((value - a) / l[from]) * l[to]; a += l[from]; b += l[to]; }
  return b;
};

// ---- planning -------------------------------------------------------------------------------------------------------
let later: ReturnType<typeof setTimeout> | undefined;
let turn = 0, ctl: AbortController | null = null, roadKey = '';
const post = async <T,>(path: string, body: object, signal: AbortSignal): Promise<T> => (await api.post<T>(`/journey/${path}`, body, { signal })).data;
const at = (p: Place): Point => [p.lat, p.lng];
const newId = () => Math.random().toString(36).slice(2, 9);

/** Works the journey out again. The road is asked for only when somewhere on it changed. */
const replan = async (pins = state.pins, form = state.form) => {
  if (!form.from || !form.to || !Number.isFinite(Date.parse(form.departAt))) return;
  clearTimeout(later);
  const mine = ++turn;
  ctl?.abort();
  const { signal } = (ctl = new AbortController());
  const old = state.plan, before = { pins: state.pins };
  set({ form, pins, busy: true, error: '' });
  try {
    const kmOf = (p: Pin) => (old ? onRoad(p.point, old.route.line, old.along).km : 0);
    const via = pins.filter((p) => p.place).sort((a, b) => kmOf(a) - kmOf(b));
    const points = [at(form.from), ...via.map((p) => [p.place!.lat, p.place!.lng] as Point), at(form.to)];
    const key = JSON.stringify(points);
    const route = old && key === roadKey ? old.route : await post<Route>('route', { points }, signal);
    const along = route === old?.route ? old.along : measure(route.line, route.km);
    // A chosen place sits where its leg of the road ends. Anything else stays at its point on the road.
    const minuteOf = new Map(via.map((p, i) => [p.id, route.legs.slice(0, i + 1).reduce((n, l) => n + l.min, 0)]));
    for (const p of pins) if (!p.place) minuteOf.set(p.id, convert(route.legs, onRoad(p.point, route.line, along).km, 'km', 'min'));
    const depart = new Date(form.departAt), order = [...pins].sort((a, b) => minuteOf.get(a.id)! - minuteOf.get(b.id)!);
    const rests = await post<Rests>('rests', { departHour: depart.getHours() + depart.getMinutes() / 60, slept: form.slept, driven: form.driven, driveMin: Math.max(1, route.min), stops: order.map((p) => ({ at: minuteOf.get(p.id)!, rest: p.rest })) }, signal);
    if (mine !== turn) return;
    let parked = 0;
    const stops = rests.breaks.map((b): Stop => {
      const pin = b.stop === undefined ? undefined : order[b.stop], min = pin ? minuteOf.get(pin.id)! : b.at, km = convert(route.legs, min, 'min', 'km');
      const arrive = depart.getTime() + (min + parked) * 60_000;
      parked += b.rest;
      return { id: pin?.id ?? `near-${Math.round(km / 5)}`, pin: pin?.id, at: min, km, point: pin?.point ?? pointAt(route.line, along, km), rest: b.rest, kind: b.kind, place: pin?.place ?? null, arrive };
    });
    roadKey = key;
    const plan: Plan = { route, along, rests, stops, depart: depart.getTime(), arrive: depart.getTime() + (route.min + parked) * 60_000, rest: parked };
    const keep = stops.find((s) => s.id === state.selected) ?? stops.find((s) => !s.place) ?? null;
    set({ plan, busy: false, selected: keep?.id ?? null });
    void lookAround(mine, signal);
    void lookUp(mine, signal);
  } catch (e) {
    if (mine !== turn || signal.aborted) return;
    // A stop that cannot be reached is not kept; the journey stays as it was.
    set({ busy: false, error: errorText(e), pins: before.pins, ...(old ? {} : { plan: null }) });
  }
};

const REACH = 12;      // km of road searched on each side of a break
const COVERS = 6;      // a search already made nearby is good enough
const covered = (p: Point) => state.pool.some((x) => kmBetween(x.near, p) < COVERS);
/** The road around a break, thinned to what the search needs. */
const stretch = (plan: Plan, km: number): Point[] => {
  const { route: { line, km: total }, along } = plan, a = Math.max(0, km - REACH), b = Math.min(total, km + REACH);
  const all = [pointAt(line, along, a), ...line.slice(indexAt(along, a), indexAt(along, b)), pointAt(line, along, b)], step = Math.ceil(all.length / 36);
  return all.filter((_, i) => i % step === 0 || i === all.length - 1);
};
const lookAround = async (mine: number, signal: AbortSignal, only?: Stop) => {
  const plan = state.plan;
  if (!plan) return;
  const todo = (only ? [only] : plan.stops).filter((s) => !s.place && !covered(s.point)).slice(0, 6);
  if (!todo.length) { set({ looking: false }); void timeDetours(); return; }
  set({ looking: true, lost: false });
  try {
    const found = await post<Raw[][]>('facilities', { paths: todo.map((s) => stretch(plan, s.km)) }, signal);
    if (mine !== turn) return;
    set({ looking: false, pool: [...state.pool, ...found.map((items, i) => ({ near: todo[i].point, items }))].slice(-40) });
    void timeDetours();
  } catch { if (mine === turn) set({ looking: false, lost: true }); }
};

export const START = 'start', END = 'end';
const lookUp = async (mine: number, signal: AbortSignal) => {
  const { plan, form } = state;
  if (!plan) return;
  const spots = [{ id: START, p: at(form.from!), at: plan.depart }, ...plan.stops.map((s) => ({ id: s.id, p: s.place ? ([s.place.lat, s.place.lng] as Point) : s.point, at: s.arrive })), { id: END, p: at(form.to!), at: plan.arrive }].slice(0, 20);
  try {
    const got = await post<(Sky | null)[]>('weather', { spots: spots.map((s) => ({ lat: s.p[0], lng: s.p[1], at: s.at })) }, signal);
    if (mine === turn) set({ sky: Object.fromEntries(spots.map((s, i) => [s.id, got[i]])), skyLost: false });
  } catch { if (mine === turn) set({ sky: {}, skyLost: true }); }
};

// ---- places near a break ----------------------------------------------------------------------------------------------
const rankCache = new WeakMap<Stop, { pool: State['pool']; extra: State['extra']; list: Facility[] }>();
/** Everything found near a break, best first: close to the road and to the right moment, open, and with something to offer. */
export const placesFor = (stop: Stop, s = state): Facility[] => {
  const hit = rankCache.get(stop);
  if (hit && hit.pool === s.pool && hit.extra === s.extra) return hit.list;
  const plan = s.plan;
  if (!plan) return [];
  const seen = new Map<string, Raw>();
  for (const x of s.pool) if (kmBetween(x.near, stop.point) < COVERS + 1) for (const i of x.items) seen.set(i.id, i);
  const list = [...seen.values()].map((r): Facility & { score: number } => {
    const { km, off } = onRoad([r.lat, r.lng], plan.route.line, plan.along, stop.km - REACH - 5, stop.km + REACH + 5);
    const open = openAt(r.hours, stop.arrive + ((km - stop.km) / 60) * 3_600_000), extra = s.extra[r.id];
    const suits = stop.kind === 'overnight' ? (r.kind === 'stay' ? -14 : 0) : r.kind === 'dhaba' ? -2 : r.kind === 'rest' ? -1.5 : r.kind === 'parking' ? 3 : r.kind === 'stay' ? 2 : 0;
    return { ...r, km, off, open, extra, score: off / 90 + Math.abs(km - stop.km) * 0.45 + suits - r.has.length * 0.6 + (open === false ? 18 : open ? -2 : 0) + (extra ?? 0) * 0.9 };
  }).filter((f) => f.off <= 1200).sort((a, b) => a.score - b.score)
    // A place drawn as a point and again as a building is one place.
    .filter((f, i, all) => !f.name || !all.slice(0, i).some((x) => x.name === f.name && x.kind === f.kind && kmBetween([x.lat, x.lng], [f.lat, f.lng]) < 0.5));
  rankCache.set(stop, { pool: s.pool, extra: s.extra, list });
  return list;
};
/** The few worth showing: no more than two of a kind, so that one row of restaurants does not hide the petrol pump. */
export const suggestions = (stop: Stop, s = state, n = 4): Facility[] => {
  const used: Partial<Record<Group, number>> = {}, open = GROUPS.length - s.off.length, each = open <= 1 ? n : open === 2 ? 3 : 2;
  return placesFor(stop, s).filter((f) => !s.passed.includes(f.id) && !s.off.includes(GROUP[f.kind]) && (used[GROUP[f.kind]] = (used[GROUP[f.kind]] ?? 0) + 1) <= each).slice(0, n);
};
/** Real extra minutes for the places of the break being looked at. One question for all of them. */
const timeDetours = async () => {
  const { plan, selected } = state, stop = plan?.stops.find((s) => s.id === selected);
  if (!plan || !stop || stop.place) return;
  const todo = [...new Map([...suggestions(stop, state, 5), ...suggestions(stop)].map((f) => [f.id, f])).values()].filter((f) => state.extra[f.id] === undefined).slice(0, 6);
  if (!todo.length) return;
  const { line, km } = plan.route, mine = turn;
  try {
    const got = await post<(number | null)[]>('detours', { from: pointAt(line, plan.along, Math.max(0, stop.km - REACH - 2)), to: pointAt(line, plan.along, Math.min(km, stop.km + REACH + 2)), stops: todo.map((f) => [f.lat, f.lng]) }, ctl!.signal);
    if (mine === turn) set({ extra: { ...state.extra, ...Object.fromEntries(todo.map((f, i) => [f.id, got[i]])) } });
  } catch { /* the distance from the road is still shown */ }
};

// ---- what the traveller can do ------------------------------------------------------------------------------------------
export const edit = (patch: Partial<Form>) => {
  const form = { ...state.form, ...patch }, moved = 'from' in patch || 'to' in patch;
  set({ form, error: '' });
  // Before the first plan nothing is asked for until the button is pressed.
  if (!(state.plan || state.busy) || !form.from || !form.to) return;
  if (moved) { set({ plan: null, pool: [], extra: {}, passed: [], sky: {}, selected: null, focus: null }); void replan([], form); return; }
  clearTimeout(later);
  later = setTimeout(() => void replan(), 450); // a slider being dragged is one change, not ten
};
export const generate = () => { set({ passed: [] }); return replan(state.pins); };
export const swap = () => edit({ from: state.form.to, to: state.form.from });
export const startOver = () => { turn++; clearTimeout(later); ctl?.abort(); roadKey = ''; set(blank()); };
export const select = (id: string | null) => {
  set({ selected: id, focus: null, aim: state.aim + 1 });
  const stop = state.plan?.stops.find((s) => s.id === id);
  if (stop && ctl) void lookAround(turn, ctl.signal, stop);
};
export const focusOn = (id: string | null, move = false) => set({ focus: id, aim: state.aim + (move ? 1 : 0) });
export const toggle = (g: Group) => { set({ off: state.off.includes(g) ? state.off.filter((x) => x !== g) : [...state.off, g] }); void timeDetours(); };
export const MAX_STOPS = 9; // as many as a Google Maps link can carry
/** Takes the place for this break. With `also`, a break that already has a place keeps it and this becomes a short stop of its own. */
export const choose = (stop: Stop, place: Facility, also = false) => {
  const own = also && !!stop.place, others = own ? state.pins : state.pins.filter((p) => p.id !== stop.pin);
  if (others.filter((p) => p.place).length >= MAX_STOPS) return false;
  const id = (own ? undefined : stop.pin) ?? newId();
  set({ selected: id, focus: place.id });
  void replan([...others, { id, place, point: [place.lat, place.lng], rest: own ? 10 : stop.rest }]);
  return true;
};
export const unchoose = (stop: Stop) => { set({ selected: null, focus: null }); return replan(state.pins.filter((p) => p.id !== stop.pin)); };
export const setRest = (stop: Stop, rest: number) => {
  const id = stop.pin ?? newId(), kept = state.pins.find((p) => p.id === stop.pin);
  if (state.selected === stop.id) set({ selected: id });
  return replan([...state.pins.filter((p) => p.id !== id), { id, place: kept?.place ?? null, point: stop.point, rest }]);
};
/** Puts this one aside and brings up the next that suits. False when there is nothing else. */
export const alternative = (stop: Stop, f: Facility) => {
  const shown = new Set(suggestions(stop).map((x) => x.id)), next = { ...state, passed: [...state.passed, f.id] };
  const fresh = suggestions(stop, next).find((x) => !shown.has(x.id));
  if (!fresh) return false;
  set({ passed: next.passed, focus: fresh.id });
  if (state.selected === stop.id) void timeDetours();
  return true;
};

export const away = (m: number) => (m < 1000 ? t('{n} m from the route', { n: Math.max(50, Math.round(m / 50) * 50) }) : t('{n} km from the route', { n: (m / 1000).toFixed(1) }));
const pair = (p: { lat: number; lng: number }) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
export const googleTo = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: pair(p), travelmode: 'driving' })}`;
export const googleTrip = () => {
  const { form, plan } = state, via = (plan?.stops ?? []).filter((s) => s.place).map((s) => pair(s.place!));
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin: pair(form.from!), destination: pair(form.to!), travelmode: 'driving', ...(via.length ? { waypoints: via.join('|') } : {}) })}`;
};

// ---- finding a place by name --------------------------------------------------------------------------------------------
const CITIES: Place[] = INDIAN_CITIES.map((c) => ({ name: c.name, detail: c.state, lat: c.lat, lng: c.lng }));
/** Known cities at once; the rest of the country when the search answers. */
export const cities = (q: string) => CITIES.filter((c) => c.name.toLowerCase().startsWith(q.trim().toLowerCase())).slice(0, 4);
export const search = async (q: string, signal: AbortSignal) => {
  const own = cities(q), more = await post<Place[]>('places', { q }, signal);
  return [...own, ...more.filter((m) => !own.some((c) => c.name === m.name && kmBetween(at(c), at(m)) < 40))].slice(0, 6);
};
export const whereAmI = (): Promise<Place> => new Promise((done, fail) => {
  if (!navigator.geolocation) { fail(new Error('Your browser cannot share a location')); return; }
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    const here = { lat: Math.round(coords.latitude * 1e4) / 1e4, lng: Math.round(coords.longitude * 1e4) / 1e4 };
    const named = await api.post<Place | null>('/journey/place-at', { at: [here.lat, here.lng] }).then((r) => r.data).catch(() => null);
    done({ name: named?.name ?? 'Current location', detail: named?.detail ?? '', ...here });
  }, (e) => fail(new Error(e.code === e.PERMISSION_DENIED ? 'Location is blocked. Type a place instead.' : 'Your location could not be found. Type a place instead.')), { timeout: 12_000, maximumAge: 300_000 });
});

// ---- Guard Buddy --------------------------------------------------------------------------------------------------------
const WANTS: [RegExp, Group, Kind | null, string][] = [
  [/\bdhabas?\b|ढाबा/i, 'food', 'dhaba', 'dhaba'], [/\b(restaurants?|food|eat|lunch|dinner|cafe)\b|खाना|रेस्टोरेंट/i, 'food', null, 'place to eat'],
  [/\b(petrol|diesel|fuel|pump|gas)\b|पेट्रोल/i, 'fuel', null, 'petrol pump'], [/\b(hotel|motel|stay|sleep over|room)\b|होटल/i, 'stay', null, 'hotel'],
  [/\b(washroom|toilet|bathroom|restroom)\b|शौचालय/i, 'washroom', null, 'washroom']
];
type Say = (summary: string, cause: string, actions: string[]) => Reply;
/** Requests about the journey on screen, answered from what is already here. */
const help = (q: string, say: Say): Reply | null => {
  const plan = state.plan;
  if (/\b(re-?calculate|re-?plan|refresh)\b.*\b(trip|route|journey)\b|\bre-?calculate\b/i.test(q)) {
    if (!plan) return say('Enter where you are going first, then I can plan it.', '', []);
    void replan();
    return say('Working your trip out again.', '', []);
  }
  const want = WANTS.find(([words]) => words.test(q));
  if (!want || !/\b(find|add|near|nearby|another|alternative|other|any|show|where|need|want)\b|ढूँढ|ढूंढ|पास|जोड़/i.test(q)) return null;
  if (!plan) return say('Enter where you are going first, then I can look along the way.', '', []);
  const [, group, kind, word] = want, on = { ...state, off: state.off.filter((g) => g !== group) };
  const stops = [...plan.stops].sort((a, b) => Number(!!a.place) - Number(!!b.place) || Number(b.id === state.selected) - Number(a.id === state.selected));
  const taken = new Set(plan.stops.map((s) => s.place?.id));
  const other = /\b(another|alternative|other)\b/i.test(q);
  for (const stop of stops) {
    const all = placesFor(stop, on).filter((f) => GROUP[f.kind] === group && (!kind || f.kind === kind) && !on.passed.includes(f.id) && !taken.has(f.id));
    const f = other && all.length > 1 ? all.find((x) => x.id !== state.focus) : all[0];
    if (!f) continue;
    const name = f.name || KIND_NAME[f.kind], far = f.off < 1000 ? `${Math.max(50, Math.round(f.off / 50) * 50)} m` : `${(f.off / 1000).toFixed(1)} km`;
    if (/\badd\b|जोड़/i.test(q)) { set({ off: on.off }); if (!choose(stop, f, true)) return say('Your trip already has as many stops as it can hold.', '', []); return say(`Added ${name} to your trip, ${far} from your route.`, '', []); }
    set({ off: on.off, selected: stop.id, focus: f.id, aim: state.aim + 1 });
    return say(`${name} is ${far} from your route, near one of your breaks.`, '', ['I have marked it on the map.']);
  }
  return say(state.lost ? 'Nearby places are not available right now.' : `I could not find a ${word} near your planned breaks.`, '', []);
};
export const helpWithTrip = () => { setHelper(help); return () => setHelper(null); };
