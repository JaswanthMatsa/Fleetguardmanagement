import config from '../config/alarm-budget.json';
import { prisma } from '../lib/prisma';

/**
 * Alarm Budget. Learns how long a driver's blinks usually last and warns when they get longer, with a threshold that
 * keeps false alarms of a new, alert driver under the rate the manager chose. Method, proof idea and tests:
 * docs/EXPERIMENTAL_RESULTS.md, study E, and ml/experiments/alarm_budget.py, which writes alarm-budget.json.
 *
 * Every 2 blinks it looks at the last 30. Ten looks make a block, and a block can start at most one warning. It can only
 * start a gentle warning, never the siren.
 */
export interface BlinkFeed { total: number; recent: number[] } // milliseconds, newest last
export type AlarmLevel = 'quiet' | 'balanced' | 'early';
export interface BlinkState { state: 'learning' | 'usual' | 'slow'; learned: number; need: number; ms: number | null; usualMs: number | null; /** 0 to 1: how close the last look came to a warning */ closeness: number; simulated?: boolean }

export const NEED = 60;     // blinks that make up "usual"
export const WINDOW = config.window; // blinks compared against it
const CLEAR = 0.6;          // a warning ends when the last look falls below this share of the threshold
const MIN_SD = 25;          // ms; a camera cannot time blinks more finely than this
const STALE_MS = 5 * 60_000;
export const SIM_USUAL_MS = 180, SIM_SPREAD_MS = 40;

interface Profile { n: number; mean: number; m2: number }
interface Session { total: number; at: number; window: number[]; slow: boolean; sinceLook: number; looks: number; alarmed: boolean; z: number }
const session = (total: number, at: number): Session => ({ total, at, window: [], slow: false, sinceLook: 0, looks: 0, alarmed: false, z: 0 });

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export class BlinkService {
  private static profiles = new Map<string, Profile>();
  private static loading = new Set<string>();
  private static sessions = new Map<string, Session>();
  private static tired = new Map<string, boolean>();
  private static level: AlarmLevel = 'balanced';

  static getLevel = () => this.level;
  static options = () => (Object.entries(config.levels) as [AlarmLevel, { alerts_per_hour_at_most: number }][]).map(([id, l]) => ({ id, perHour: l.alerts_per_hour_at_most }));
  static async loadLevel() {
    const row = await prisma.setting.findUnique({ where: { key: 'alarmLevel' } }).catch(() => null); // no table yet: keep the default
    if (row && row.value in config.levels) this.level = row.value as AlarmLevel;
  }
  static async setLevel(level: AlarmLevel) {
    await prisma.setting.upsert({ where: { key: 'alarmLevel' }, create: { key: 'alarmLevel', value: level }, update: { value: level } });
    this.level = level;
  }

  private static async load(driverId: string) {
    if (this.loading.has(driverId)) return;
    this.loading.add(driverId);
    try {
      const row = await prisma.driverBlinks.findUnique({ where: { driverId } });
      const check = await prisma.fitnessCheck.findFirst({ where: { driverId, createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, orderBy: { createdAt: 'desc' }, select: { result: true } });
      this.tired.set(driverId, check?.result === 'TIRED');
      this.profiles.set(driverId, row ? { n: row.n, mean: row.mean, m2: row.m2 } : { n: 0, mean: 0, m2: 0 });
    } catch (e: any) {
      console.warn('[Blinks] Not available. Run: npx prisma db push', e.code ?? '');
      setTimeout(() => this.loading.delete(driverId), 60_000);
      return;
    }
    this.loading.delete(driverId);
  }

  /** `now` and `profile` let tests run without a clock or a database. */
  static update(driverId: string | undefined, feed: BlinkFeed | undefined, now = Date.now()): BlinkState | null {
    if (!driverId || !feed) return null;
    const p = this.profiles.get(driverId);
    if (!p) { void this.load(driverId); return null; }

    let s = this.sessions.get(driverId);
    // First sight of this driver, or the camera program restarted: earlier blinks may be someone else's.
    if (!s || feed.total < s.total) this.sessions.set(driverId, (s = session(feed.total, now)));
    if (now - s.at > STALE_MS) this.sessions.set(driverId, (s = session(s.total, now)));
    const fresh = feed.total > s.total ? feed.recent.slice(-Math.min(feed.total - s.total, feed.recent.length)) : [];
    s.total = feed.total;
    if (fresh.length) s.at = now;

    for (const ms of fresh) {
      if (p.n < NEED) {
        if (this.tired.get(driverId)) continue; // never learn "usual" from a driver who just failed the fit check
        p.n++;
        const d = ms - p.mean;
        p.mean += d / p.n;
        p.m2 += d * (ms - p.mean);
        if (p.n % 10 === 0) this.save(driverId, p);
        continue;
      }
      s.window = [...s.window.slice(-(WINDOW - 1)), ms];
      if (s.window.length < WINDOW || ++s.sinceLook < config.step) continue;
      s.sinceLook = 0;
      if (s.looks === config.block) { s.looks = 0; s.alarmed = false; } // a new block starts clean
      s.looks++;
      s.z = (mean(s.window) - p.mean) / Math.max(MIN_SD, Math.sqrt(p.m2 / (p.n - 1)));
      const limit = config.levels[this.level].threshold;
      if (s.z >= limit && !s.alarmed) s.slow = s.alarmed = true;
      else if (s.z < limit * CLEAR) s.slow = false;
    }

    if (p.n < NEED) return { state: 'learning', learned: p.n, need: NEED, ms: null, usualMs: null, closeness: 0 };
    const full = s.window.length === WINDOW;
    const ms = full ? mean(s.window) : null;
    return { state: s.slow ? 'slow' : 'usual', learned: p.n, need: NEED, ms: ms === null ? null : Math.round(ms), usualMs: Math.round(p.mean),
      closeness: full ? Math.round(Math.min(1, Math.max(0, s.z / config.levels[this.level].threshold)) * 100) / 100 : 0 };
  }

  private static save(driverId: string, p: Profile) {
    if (driverId.startsWith('try:')) return;
    prisma.driverBlinks.upsert({ where: { driverId }, create: { driverId, ...p }, update: { ...p } }).catch((e) => console.warn('[Blinks] Not saved:', e.message));
  }

  static async relearn(driverId: string) {
    await prisma.driverBlinks.deleteMany({ where: { driverId } });
    this.seed(driverId, { n: 0, mean: 0, m2: 0 });
  }

  /** A new check changes whether we may learn. */
  static checked(driverId: string, tired: boolean) { this.tired.set(driverId, tired); }
  /** A demo truck has no camera, so its blinks are made up. They live under their own name and are never saved. */
  static simulated(vehicleId: string, feed: BlinkFeed, now: number): BlinkState | null {
    const key = `sim:${vehicleId}`;
    if (!this.profiles.has(key)) this.seed(key, { n: NEED, mean: SIM_USUAL_MS, m2: SIM_SPREAD_MS ** 2 * (NEED - 1) });
    const s = this.update(key, feed, now);
    return s && { ...s, simulated: true };
  }
  /** Someone trying the browser camera has a "usual" of their own. It lives in memory and is never saved. */
  static practice(userId: string, feed: BlinkFeed, now: number): BlinkState | null {
    const key = `try:${userId}`;
    if (!this.profiles.has(key)) {
      for (const k of this.profiles.keys()) if (k.startsWith('try:') && this.profiles.size > 2000) { this.profiles.delete(k); this.sessions.delete(k); }
      this.seed(key, { n: 0, mean: 0, m2: 0 });
    }
    return this.update(key, feed, now);
  }
  static seed(driverId: string, p: Profile) { this.profiles.set(driverId, p); this.sessions.delete(driverId); }
}
