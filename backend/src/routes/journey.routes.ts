import { Router, Response } from 'express';
import { z } from 'zod';
import { problem } from '../lib/http';
import { rateLimit } from '../lib/rate-limit';
import type { AuthRequest } from '../middleware/auth.middleware';
import { detours, facilities, placeAt, places, rests, route, weather } from '../services/journey.service';

/** The trip planner. Open to everyone who is signed in, visitors too: it answers questions and stores nothing. */
const router = Router();
const lat = z.number().min(-90).max(90), lng = z.number().min(-180).max(180), point = z.tuple([lat, lng]);

/** Bodies, not addresses: where somebody is going stays out of every log. */
const answer = <T extends z.ZodType>(schema: T, run: (body: z.infer<T>) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: problem(body.error) });
  return res.json(await run(body.data));
};

router.post('/places', rateLimit(90, 60_000), answer(z.object({ q: z.string().trim().min(2).max(80) }), ({ q }) => places(q)));
router.post('/place-at', rateLimit(10, 60_000), answer(z.object({ at: point }), ({ at }) => placeAt(at)));
router.post('/route', rateLimit(30, 60_000), answer(z.object({ points: z.array(point).min(2).max(12) }), ({ points }) => route(points)));
router.post('/rests', rateLimit(60, 60_000), answer(z.object({ departHour: z.number().min(0).max(24), slept: z.number().min(0).max(14), driven: z.number().min(0).max(16), driveMin: z.number().positive().max(6000), stops: z.array(z.object({ at: z.number().min(0), rest: z.number().min(5).max(1440) })).max(12) }), rests));
router.post('/facilities', rateLimit(12, 60_000), answer(z.object({ paths: z.array(z.array(point).min(2).max(40)).min(1).max(6) }), ({ paths }) => facilities(paths)));
router.post('/detours', rateLimit(30, 60_000), answer(z.object({ from: point, to: point, stops: z.array(point).min(1).max(8) }), ({ from, to, stops }) => detours(from, to, stops)));
router.post('/weather', rateLimit(30, 60_000), answer(z.object({ spots: z.array(z.object({ lat, lng, at: z.number() })).min(1).max(20) }), ({ spots }) => weather(spots)));

export default router;
