import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';

/** At most `max` requests per window for each user, or each address for guests and when nobody is signed in. One server, so memory is enough. */
export const rateLimit = (max: number, windowMs: number, keyOf: (req: AuthRequest) => string = (req) => (req.user?.role === 'GUEST' ? undefined : req.user?.id) ?? req.ip ?? 'unknown') => {
  const seen = new Map<string, { n: number; until: number }>();
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const now = Date.now(), key = keyOf(req);
    if (seen.size > 5000) for (const [k, v] of seen) if (v.until <= now) seen.delete(k);
    let slot = seen.get(key);
    if (!slot || slot.until <= now) seen.set(key, (slot = { n: 0, until: now + windowMs }));
    if (++slot.n > max) {
      const wait = Math.ceil((slot.until - now) / 1000);
      return res.status(429).set('Retry-After', String(wait)).json({ error: `Too many requests. Try again in ${wait} seconds.` });
    }
    next();
  };
};
