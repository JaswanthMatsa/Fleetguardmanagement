import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export const verifyToken = (token: string) => jwt.verify(token, ENV.JWT_SECRET) as AuthenticatedUser;

const bearer = (req: Request) => {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
};

export const isEdgeToken = (token?: string) => {
  if (!token || !ENV.ADAS_EDGE_TOKEN) return false;
  const hash = (v: string) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(hash(token), hash(ENV.ADAS_EDGE_TOKEN));
};

/** 401 = not signed in (the client logs out). 403 is reserved for "signed in, but not allowed". */
export const authenticateJwt = (req: AuthRequest, res: Response, next: NextFunction) => {
  // <img> cannot send headers, so the MJPEG stream alone may pass its token in the URL.
  const queryToken = req.originalUrl.startsWith('/api/adas/stream') ? req.query.token : undefined;
  const token = bearer(req) ?? (typeof queryToken === 'string' ? queryToken : undefined);
  if (!token) return res.status(401).json({ error: 'Sign in required' });
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
};

/** Accepts an in-vehicle device token, otherwise falls back to a user session. */
export const authenticateDeviceOrJwt = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (isEdgeToken(bearer(req))) {
    req.user = { id: 'edge-device', email: '', name: 'Edge device', role: 'DEVICE' };
    return next();
  }
  return authenticateJwt(req, res, next);
};
