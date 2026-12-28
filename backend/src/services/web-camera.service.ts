import { z } from 'zod';
import type { BlinkFeed } from './blink.service';

/**
 * Eye readings from a camera that runs in the user's own browser. The video never leaves their device: the page sends
 * these few numbers twice a second. They stay in memory only while they are fresh.
 */
export const readingSchema = z.object({
  vehicleId: z.string().min(1).max(60),
  face: z.boolean(),
  ear: z.number().min(0).max(1),
  mar: z.number().min(0).max(3),
  stage: z.number().int().min(0).max(3),
  closure: z.number().min(0).max(3600),
  blinks: z.object({ total: z.number().int().min(0).max(1e6), recent: z.array(z.number().min(0).max(5000)).max(30) })
});

export interface WebReading {
  userId: string; socketId: string;
  /** From someone trying the app: warn on screen, but record, text and email nothing. */
  practice: boolean;
  faceDetected: boolean; ear: number; mar: number; stage: number; closureDuration: number; blinks: BlinkFeed; updatedAt: number;
}

const FRESH_MS = 2500;

export class WebCameraService {
  private static readings = new Map<string, WebReading>();

  static get(vehicleId: string, now = Date.now()): WebReading | null {
    const r = this.readings.get(vehicleId);
    return r && now - r.updatedAt < FRESH_MS ? r : null;
  }

  /** One camera per truck. The first keeps it until it stops sending. */
  static put(vehicleId: string, from: { userId: string; socketId: string; practice: boolean }, r: z.infer<typeof readingSchema>, now = Date.now()) {
    const held = this.get(vehicleId, now);
    if (held && held.socketId !== from.socketId) return false;
    this.stop(from.socketId, vehicleId);
    this.readings.set(vehicleId, { ...from, faceDetected: r.face, ear: r.ear, mar: r.mar, stage: r.stage, closureDuration: r.closure, blinks: r.blinks, updatedAt: now });
    return true;
  }

  static stop(socketId: string, except?: string) {
    for (const [id, r] of this.readings) if (r.socketId === socketId && id !== except) this.readings.delete(id);
  }
}
