import { useMemo, useSyncExternalStore } from 'react';

/**
 * Weather for the atmosphere layer, the mascot and the assistant.
 *
 * Off by default, and off means off: no fetching, no timers, no particles. Live weather comes from
 * Open-Meteo, which needs no key and asks only for credit. We hold each answer for twenty minutes,
 * never run two requests for the same place at once, and fall back to the last answer we had, so a
 * slow or missing network changes nothing the user can see beyond a stale reading.
 */
export type Mode = 'off' | 'live' | 'sim';
export type Intensity = 'low' | 'medium' | 'high';
export type Sky =
  | 'sunny' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog' | 'wind'
  | 'sunrise' | 'sunset' | 'night' | 'after-rain' | 'heat';

export const SKIES: Sky[] = ['sunny', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'wind', 'sunrise', 'sunset', 'night', 'after-rain', 'heat'];
export const SKY_NAME: Record<Sky, string> = {
  sunny: 'Sunny', cloudy: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', fog: 'Fog',
  wind: 'Windy', sunrise: 'Sunrise', sunset: 'Sunset', night: 'Night', 'after-rain': 'After the rain', heat: 'Extreme heat'
};

/** What the rest of the app reads. Everything here is either measured or chosen by the user. */
export interface Reading {
  sky: Sky;
  temperature: number | null;        // °C
  feelsLike: number | null;          // °C
  humidity: number | null;           // %
  precipitation: number | null;      // mm in the last hour
  rain: number | null;               // mm
  snowfall: number | null;           // cm
  cloudCover: number | null;         // %
  visibility: number | null;         // m
  wind: number | null;               // km/h
  windDirection: number | null;      // degrees the wind comes from
  gusts: number | null;              // km/h
  isDay: boolean;
  sunrise: string | null;
  sunset: string | null;
  place: string;
  at: number;                        // when we read it
  source: 'live' | 'simulated' | 'last known';
}

interface State {
  mode: Mode;
  pick: Sky;                         // the condition chosen in simulated mode
  intensity: Intensity;
  dayNight: boolean;                 // let the clock move sunrise, sunset and night along
  reading: Reading | null;
  loading: boolean;
  failed: boolean;
}

const KEY = 'fleetguard.weather';
const CACHE_MS = 20 * 60 * 1000;
const TIMEOUT_MS = 8000;

/** Open-Meteo's WMO codes, grouped into the skies we can draw. */
export const fromCode = (code: number, day: boolean, wind: number): Sky => {
  if (code >= 95) return 'storm';
  if (code >= 85 || (code >= 71 && code <= 77)) return 'snow';
  if (code >= 80 || (code >= 61 && code <= 67) || (code >= 51 && code <= 57)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (wind >= 38) return 'wind';
  if (code === 3) return 'cloudy';
  if (code === 1 || code === 2) return day ? 'cloudy' : 'night';
  return day ? 'sunny' : 'night';
};

const saved = (): Partial<State> => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<State>;
    return {
      mode: (['off', 'live', 'sim'] as Mode[]).includes(raw.mode as Mode) ? raw.mode : 'off',
      pick: SKIES.includes(raw.pick as Sky) ? raw.pick : 'rain',
      intensity: (['low', 'medium', 'high'] as Intensity[]).includes(raw.intensity as Intensity) ? raw.intensity : 'medium',
      dayNight: raw.dayNight ?? true
    };
  } catch {
    return {};
  }
};

let state: State = { mode: 'off', pick: 'rain', intensity: 'medium', dayNight: true, reading: null, loading: false, failed: false, ...saved() };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useWeather = () => useSyncExternalStore(subscribe, () => state);
export const weatherNow = () => state;

const keep = () => localStorage.setItem(KEY, JSON.stringify({ mode: state.mode, pick: state.pick, intensity: state.intensity, dayNight: state.dayNight }));

/** The simulated fleet drives between Bengaluru and Mumbai; we read the weather there, not the user's. */
const PLACE = { lat: 12.97, lon: 77.59, name: 'Bengaluru' };

const READING_KEY = 'fleetguard.weather.last';
const recall = (): Reading | null => {
  try {
    const r = JSON.parse(localStorage.getItem(READING_KEY) ?? 'null') as Reading | null;
    return r && typeof r.at === 'number' && Date.now() - r.at < CACHE_MS ? r : null;
  } catch { return null; }
};

let inFlight: Promise<Reading | null> | null = null;
let lastGood: Reading | null = recall();
let timer = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fetchOnce = async (): Promise<Reading> => {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${PLACE.lat}&longitude=${PLACE.lon}`
    + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,snowfall,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day'
    + '&daily=sunrise,sunset&timezone=auto&forecast_days=1';
  const stop = new AbortController();
  const bell = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(String(res.status));
    const d = await res.json() as { current: Record<string, number>; daily: Record<string, string[]> };
    const c = d.current;
    const day = c.is_day === 1;
    return {
      sky: fromCode(c.weather_code, day, c.wind_speed_10m ?? 0),
      temperature: c.temperature_2m ?? null,
      feelsLike: c.apparent_temperature ?? null,
      humidity: c.relative_humidity_2m ?? null,
      precipitation: c.precipitation ?? null,
      rain: c.rain ?? null,
      snowfall: c.snowfall ?? null,
      cloudCover: c.cloud_cover ?? null,
      visibility: c.visibility ?? null,
      wind: c.wind_speed_10m ?? null,
      windDirection: c.wind_direction_10m ?? null,
      gusts: c.wind_gusts_10m ?? null,
      isDay: day,
      sunrise: d.daily?.sunrise?.[0] ?? null,
      sunset: d.daily?.sunset?.[0] ?? null,
      place: PLACE.name,
      at: Date.now(),
      source: 'live'
    };
  } finally {
    clearTimeout(bell);
  }
};

/** Three tries at most, backing off, because a weather reading is never worth hammering a free service for. */
const load = async (): Promise<Reading | null> => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetchOnce();
    } catch {
      if (attempt < 2) await sleep(600 * 2 ** attempt);
    }
  }
  return null;
};

export const refresh = async (force = false) => {
  if (state.mode !== 'live') return;
  const fresh = lastGood && Date.now() - lastGood.at < CACHE_MS;
  if (fresh && !force) { set({ reading: lastGood, failed: false }); return; }
  if (inFlight) { await inFlight; return; }
  set({ loading: true });
  inFlight = load();
  const got = await inFlight;
  inFlight = null;
  if (got) {
    lastGood = got;
    try { localStorage.setItem(READING_KEY, JSON.stringify(got)); } catch { /* a full quota is not worth an error */ }
    set({ reading: got, loading: false, failed: false });
  } else {
    // Nothing new. Keep showing the last reading rather than emptying the sky.
    set({ reading: lastGood ? { ...lastGood, source: 'last known' } : null, loading: false, failed: true });
  }
};

const stopTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
const startTimer = () => {
  stopTimer();
  timer = window.setInterval(() => { if (state.mode === 'live' && !document.hidden) void refresh(); }, CACHE_MS);
};

export const setMode = (mode: Mode) => {
  set({ mode, failed: false });
  keep();
  if (mode === 'live') { void refresh(); startTimer(); } else { stopTimer(); }
  if (mode === 'off') set({ reading: null });
};
export const setSky = (pick: Sky) => { set({ pick }); keep(); };
export const setIntensity = (intensity: Intensity) => { set({ intensity }); keep(); };
export const setDayNight = (dayNight: boolean) => { set({ dayNight }); keep(); };

if (state.mode === 'live') { void refresh(); startTimer(); }

/** Sunrise and sunset are only interesting near the hour they happen. */
const byClock = (sky: Sky): Sky => {
  const h = new Date().getHours();
  if (h >= 5 && h < 7) return 'sunrise';
  if (h >= 18 && h < 20) return 'sunset';
  if (h >= 20 || h < 5) return 'night';
  return sky;
};

/** The sky the app should draw right now, and how hard. One place, so every layer agrees. */
export const skyNow = (s: State = state): { sky: Sky; strength: number; wind: number; windFrom: number } | null => {
  if (s.mode === 'off') return null;
  const strength = s.intensity === 'low' ? 0.45 : s.intensity === 'high' ? 1 : 0.72;
  if (s.mode === 'sim') {
    const sky = s.dayNight && (s.pick === 'sunny' || s.pick === 'cloudy') ? byClock(s.pick) : s.pick;
    return { sky, strength, wind: 14, windFrom: 220 };
  }
  if (!s.reading) return null;
  const r = s.reading;
  let sky = r.sky;
  if (s.dayNight && (sky === 'sunny' || sky === 'cloudy')) sky = byClock(sky);
  if (!r.isDay && (sky === 'sunny' || sky === 'cloudy')) sky = 'night';
  if (sky === 'sunny' && (r.temperature ?? 0) >= 38) sky = 'heat';
  return { sky, strength, wind: r.wind ?? 10, windFrom: r.windDirection ?? 220 };
};

/**
 * The sky as a value that only changes when it really changes.
 *
 * skyNow() builds a fresh object each call, so using it straight from a component would give every
 * effect a new dependency on every render. This memoises on the three fields that matter.
 */
export const useSky = () => {
  const s = useWeather();
  const now = skyNow(s);
  const sky = now?.sky ?? null, strength = now?.strength ?? 0, wind = now?.wind ?? 0, windFrom = now?.windFrom ?? 0;
  return useMemo(() => (sky ? { sky: sky as Sky, strength, wind, windFrom } : null), [sky, strength, wind, windFrom]);
};
