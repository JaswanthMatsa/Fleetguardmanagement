/**
 * Driver's wrist band: heart rate and movement in, vibration out.
 *
 * The band supports the camera and never replaces it. It cannot raise an alert on its own; when it agrees
 * with a warning that is already showing, that warning also vibrates. Its limits below are starting points
 * and have not been tested on drivers. Readings live in memory only: heart rate is health data.
 */
export interface BandReading { heartRate?: number; motion?: number; worn?: boolean; battery?: number }
export type Buzz = 'short' | 'long' | null;
export interface BandState {
  heartRate: number | null; usual: number | null; still: boolean; worn: boolean; battery: number | null;
  simulated: boolean; agrees: boolean; buzz: Buzz;
}

const LOST_MS = 10_000;     // no message for this long: treat the band as gone
const LEARN = 20;           // readings needed before "usual" means anything
const BASELINE = 120;       // "usual" is fixed after this many
const DROP = 0.92;          // heart rate at least 8% under usual
const STILL_MOTION = 0.05;  // g
const STILL_MS = 10_000;

interface Band { at: number; reading: BandReading; recent: number[]; first: number[]; stillSince: number | null; simulated: boolean; buzz: Buzz }

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

export class BandService {
  private static bands = new Map<string, Band>();
  private static simulating = new Set<string>();

  /** Returns the vibration the band should play now. A real band takes over from a simulated one. */
  static ingest(vehicleId: string, reading: BandReading, simulated = false, now = Date.now()): Buzz {
    let b = this.bands.get(vehicleId);
    if (!simulated) this.simulating.delete(vehicleId);
    const worn = reading.worn !== false;
    // Taken off, lost or swapped: whoever wears it next has a different heart.
    if (!b || !worn || b.simulated !== simulated || now - b.at > LOST_MS * 6) {
      b = { at: now, reading, recent: [], first: [], stillSince: null, simulated, buzz: null };
      this.bands.set(vehicleId, b);
    }
    b.at = now;
    b.reading = reading;
    if (!worn) return null;
    if (reading.heartRate !== undefined) {
      b.recent = [...b.recent.slice(-4), reading.heartRate];
      if (b.first.length < BASELINE) b.first.push(reading.heartRate);
    }
    if (reading.motion === undefined || reading.motion > STILL_MOTION) b.stillSince = null;
    else b.stillSince ??= now;
    return b.buzz;
  }

  static state(vehicleId: string, now = Date.now()): BandState | null {
    const b = this.bands.get(vehicleId);
    if (!b || now - b.at > LOST_MS) return null;
    const heartRate = b.recent.length ? median(b.recent) : null;
    const usual = b.first.length >= LEARN ? median(b.first) : null;
    const still = b.stillSince !== null && now - b.stillSince >= STILL_MS;
    return {
      heartRate, usual, still, worn: b.reading.worn !== false, battery: b.reading.battery ?? null, simulated: b.simulated,
      agrees: still && heartRate !== null && usual !== null && heartRate <= usual * DROP, buzz: b.buzz
    };
  }

  /** Called with every safety decision. Only ever strengthens an alert that already exists. */
  static apply(vehicleId: string, decision: { recommendedIntervention: string; modulatedStage: number }, now = Date.now()): BandState | null {
    const s = this.state(vehicleId, now);
    if (!s) return null;
    if (s.worn && s.agrees && decision.recommendedIntervention === 'LEVEL_1_VISUAL') {
      decision.recommendedIntervention = 'LEVEL_2_HAPTIC';
      decision.modulatedStage = Math.max(decision.modulatedStage, 2);
    }
    const level = decision.recommendedIntervention;
    const buzz: Buzz = !s.worn ? null : level === 'LEVEL_3_ACOUSTIC_EMERGENCY' ? 'long' : level === 'LEVEL_2_HAPTIC' ? 'short' : null;
    this.bands.get(vehicleId)!.buzz = buzz;
    return { ...s, buzz };
  }

  static simulate(vehicleId: string, on: boolean) {
    if (on) this.simulating.add(vehicleId);
    else {
      this.simulating.delete(vehicleId);
      if (this.bands.get(vehicleId)?.simulated) this.bands.delete(vehicleId);
    }
  }

  /** One made-up reading a second. `drowsy` runs from 0 to 1. Real hearts change over minutes; this is sped up for the demo. */
  static tick(vehicleId: string, drowsy: number, now = Date.now()) {
    if (!this.simulating.has(vehicleId)) return;
    this.ingest(vehicleId, {
      heartRate: Math.round(74 + Math.sin(now / 9000) * 1.5 + (Math.random() - 0.5) * 2 - 12 * drowsy),
      motion: drowsy > 0.35 ? 0.01 + Math.random() * 0.02 : 0.08 + Math.random() * 0.15,
      worn: true, battery: 82
    }, true, now);
  }
}
