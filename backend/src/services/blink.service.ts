import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Learns how long a driver's blinks usually last and notices when they get longer.
 *
 * The rule and its limit come from ml/src/test_usual.py: on 58 people it warned about half of the drowsy ones and
 * 1 in 11 alert ones over the same viewing time. Good enough to ask a question, so it can only start a gentle warning.
 */
export interface BlinkFeed { total: number; recent: number[] } // milliseconds, newest last
export interface BlinkState { state: 'learning' | 'usual' | 'slow'; learned: number; need: number; ms: number | null; usualMs: number | null }

export const NEED = 60;     // blinks that make up "usual"
export const WINDOW = 30;   // blinks compared against it
const SLOW = 0.8;           // standard deviations above usual
const SLOW_OFF = 0.5;
const MIN_SD = 25;          // ms; a camera cannot time blinks more finely than this
const STALE_MS = 5 * 60_000;

interface Profile { n: number; mean: number; m2: number }
interface Session { total: number; at: number; window: number[]; slow: boolean }

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export class BlinkService {
  private static profiles = new Map<string, Profile>();
  private static loading = new Set<string>();
  private static sessions = new Map<string, Session>();
  private static tired = new Map<string, boolean>();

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
    if (!s || feed.total < s.total) this.sessions.set(driverId, (s = { total: feed.total, at: now, window: [], slow: false }));
    if (now - s.at > STALE_MS) { s.window = []; s.slow = false; }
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
      } else s.window = [...s.window.slice(-(WINDOW - 1)), ms];
    }

    if (p.n < NEED) return { state: 'learning', learned: p.n, need: NEED, ms: null, usualMs: null };
    const full = s.window.length === WINDOW;
    const ms = full ? mean(s.window) : null;
    const z = ms === null ? 0 : (ms - p.mean) / Math.max(MIN_SD, Math.sqrt(p.m2 / (p.n - 1)));
    s.slow = z >= (s.slow ? SLOW_OFF : SLOW);
    return { state: s.slow ? 'slow' : 'usual', learned: p.n, need: NEED, ms: ms === null ? null : Math.round(ms), usualMs: Math.round(p.mean) };
  }

  private static save(driverId: string, p: Profile) {
    prisma.driverBlinks.upsert({ where: { driverId }, create: { driverId, ...p }, update: { ...p } }).catch((e) => console.warn('[Blinks] Not saved:', e.message));
  }

  static async relearn(driverId: string) {
    await prisma.driverBlinks.deleteMany({ where: { driverId } });
    this.seed(driverId, { n: 0, mean: 0, m2: 0 });
  }

  /** A new check changes whether we may learn. */
  static checked(driverId: string, tired: boolean) { this.tired.set(driverId, tired); }
  static seed(driverId: string, p: Profile) { this.profiles.set(driverId, p); this.sessions.delete(driverId); }
}
