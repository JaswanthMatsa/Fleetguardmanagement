import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';

/** GUEST looks around without an account. MEMBER signed up by themselves. Both see what a manager sees; a manager or admin account comes from the admin. */
export const VIEWERS = ['GUEST', 'MEMBER'];
const PRIVATE = /^\/api\/(users|adas|notifications)(\/|\?|$)/i; // people's accounts, the cab video and who gets alerts
const GUEST_MAY = /^\/api\/(ai\/copilot|simulation\/(run|calculate-route))\/?(\?|$)/i; // answers only, nothing is changed
const MEMBER_MAY = /^\/api\/simulation\/(start|pause|resume|stop|trigger-scenario|band)\/?(\?|$)/i;

const viewerAllowed = (req: AuthRequest) => {
  if (PRIVATE.test(req.originalUrl)) return false;
  if (req.method === 'GET' || req.method === 'HEAD' || GUEST_MAY.test(req.originalUrl)) return true;
  return req.user!.role === 'MEMBER' && MEMBER_MAY.test(req.originalUrl);
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in required' });
    if (VIEWERS.includes(req.user.role) && allowedRoles.includes('FLEET_MANAGER')) {
      return viewerAllowed(req) ? next() : res.status(403).json({ error: req.user.role === 'GUEST' ? 'Create a free account to do this' : 'Only a manager can do this' });
    }
    if (!allowedRoles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed for your role' });
    next();
  };
};

export const STAFF = ['ADMIN', 'FLEET_MANAGER'];
export const adminOnly = requireRole('ADMIN');
export const staffOnly = requireRole(...STAFF);
export const staffOrMaintenance = requireRole(...STAFF, 'MAINTENANCE_MANAGER');
export const staffOrDevice = requireRole(...STAFF, 'DEVICE');
