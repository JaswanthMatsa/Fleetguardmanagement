import { z } from 'zod';

/**
 * Reaction check before a trip, modelled on the vigilance test sleep researchers use (PVT, 500 ms lapses).
 * A screening aid, not a medical test: the limits are starting points and have not been tested on drivers.
 */
export const LAPSE_MS = 500;
export const MISS_MS = 3000; // no tap by now counts as this
const SLOWER = 1.2;          // against the driver's own usual
const NEED = 3;              // good checks before "usual" is known

export const fitnessSchema = z.object({
  times: z.array(z.number().min(100).max(MISS_MS)).min(10).max(60),
  falseStarts: z.number().int().min(0).max(500)
});

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** `past` holds the medians of this driver's recent good checks. */
export const judge = ({ times, falseStarts }: z.infer<typeof fitnessSchema>, past: number[]) => {
  const medianMs = Math.round(median(times));
  const lapses = times.filter((t) => t >= LAPSE_MS).length;
  const usualMs = past.length >= NEED ? Math.round(median(past)) : null;
  const slow = medianMs >= Math.min(LAPSE_MS, usualMs === null ? LAPSE_MS : usualMs * SLOWER);
  const result: 'READY' | 'TIRED' | 'REDO' =
    falseStarts > Math.max(3, times.length * 0.2) ? 'REDO' : slow || lapses / times.length >= 0.2 ? 'TIRED' : 'READY';
  return { result, medianMs, lapses, falseStarts, shown: times.length, usualMs };
};
