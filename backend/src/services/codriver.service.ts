/**
 * Co-driver: when a warning starts it asks the driver "Are you awake?" and waits for a tap.
 *
 * Safety rules, all decided here rather than on the screen:
 * - It only asks when the driver's screen is open with sound on, so nobody is reported for a question they never heard.
 * - A tap is ignored while the eyes are closed, and never quiets an alarm that has another cause.
 * - Tapping can become a reflex, so the third answer in ten minutes no longer hides the warning.
 */
export interface CoDriverState { state: 'asking' | 'answered' | 'no_answer'; id: number; secondsLeft: number; answeredSec: number | null; quiet: boolean; missed: boolean }
interface Decision { recommendedIntervention: string; modulatedStage: number; forecast_delayed?: boolean; isSuppressed?: boolean }
interface Talk { state: CoDriverState['state']; id: number; askedAt: number; answeredAt: number; quiet: boolean; lastCycle: number }

export const ANSWER_MS = 7_000;
export const QUIET_MS = 60_000;
const REPEAT_MS = 10 * 60_000;
const MAX_QUIET = 2;
const GONE_MS = 5_000; // no safety cycle for this long: the trip stopped
const ALARM = 'LEVEL_3_ACOUSTIC_EMERGENCY';

export class CoDriverService {
  private static screens = new Map<string, Set<string>>();
  private static talks = new Map<string, Talk>();
  private static answers = new Map<string, number[]>();
  private static eyesClosed = new Map<string, boolean>();
  private static nextId = 1;

  static setReady(vehicleId: string, screenId: string, ready: boolean) {
    const s = this.screens.get(vehicleId) ?? new Set<string>();
    if (ready) s.add(screenId); else s.delete(screenId);
    if (s.size) this.screens.set(vehicleId, s); else this.screens.delete(vehicleId);
  }

  static screenGone(screenId: string) {
    for (const id of [...this.screens.keys()]) this.setReady(id, screenId, false);
  }

  /** True if the answer counted. */
  static answer(vehicleId: string, id: number, now = Date.now()): boolean {
    const t = this.talks.get(vehicleId);
    if (!t || t.id !== id || t.state === 'answered' || this.eyesClosed.get(vehicleId)) return false;
    const recent = [...(this.answers.get(vehicleId) ?? []).filter((a) => now - a < REPEAT_MS), now];
    this.answers.set(vehicleId, recent);
    Object.assign(t, { state: 'answered', answeredAt: now, quiet: recent.length <= MAX_QUIET });
    return true;
  }

  /** Called with every safety decision, after everything else has had its say. */
  static apply(vehicleId: string, decision: Decision, rawStage: number, now = Date.now()): CoDriverState | null {
    const closed = rawStage >= 2;
    this.eyesClosed.set(vehicleId, closed);
    let t = this.talks.get(vehicleId);
    const drop = () => { this.talks.delete(vehicleId); t = undefined; };
    const alarm = decision.recommendedIntervention === ALARM;
    const busy = !!decision.forecast_delayed || !!decision.isSuppressed; // mid-manoeuvre

    if (t && now - t.lastCycle > GONE_MS) drop();
    if (t && t.state !== 'answered' && !this.screens.has(vehicleId)) drop();
    if (t?.state === 'answered' && now - t.answeredAt > QUIET_MS) drop();
    if (t?.state === 'asking' && (alarm || closed)) drop(); // the real alarm takes over
    if (t?.state === 'asking' && busy) t.askedAt += now - t.lastCycle; // hands are full: stop the clock

    if (!t && !alarm && !closed && !busy && decision.recommendedIntervention !== 'NONE' && this.screens.has(vehicleId)) {
      t = { state: 'asking', id: this.nextId++, askedAt: now, answeredAt: 0, quiet: false, lastCycle: now };
      this.talks.set(vehicleId, t);
    }
    if (!t) return null;
    t.lastCycle = now;

    let missed = false;
    if (t.state === 'asking' && now - t.askedAt >= ANSWER_MS) { t.state = 'no_answer'; missed = true; }
    if (t.state === 'no_answer') {
      decision.recommendedIntervention = ALARM;
      decision.modulatedStage = 3;
    } else if (t.state === 'answered' && t.quiet && !alarm && !closed) {
      decision.recommendedIntervention = 'NONE';
      decision.modulatedStage = 0;
    }
    return {
      state: t.state, id: t.id, missed, quiet: t.state === 'answered' && t.quiet && !closed,
      secondsLeft: t.state === 'asking' ? Math.max(0, (ANSWER_MS - (now - t.askedAt)) / 1000) : 0,
      answeredSec: t.state === 'answered' ? Math.round((t.answeredAt - t.askedAt) / 100) / 10 : null
    };
  }
}
