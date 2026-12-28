import type { Response } from 'express';
import type { z } from 'zod';

const KNOWN: Record<string, [number, string]> = { P2025: [404, 'Not found'], P2002: [409, 'Already exists'], P2003: [400, 'Refers to something that does not exist'] };

/** Logs the real reason for the operator and tells the caller only what they can act on. */
export const fail = (res: Response, what: string, error: any) => {
  const [status, reason] = KNOWN[error?.code] ?? [500, ''];
  if (status === 500) console.error(`[${what}]`, error?.message ?? error);
  return res.status(status).json({ error: reason ? `${what}: ${reason.toLowerCase()}` : what });
};

/** First problem in plain words, for a 400 reply. */
export const problem = (e: z.ZodError) => {
  const { path, message } = e.issues[0];
  return path.length ? `${path.join('.')}: ${message}` : message;
};
