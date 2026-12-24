import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in required' });
    if (!allowedRoles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed for your role' });
    next();
  };
};

export const STAFF = ['ADMIN', 'FLEET_MANAGER'];
export const adminOnly = requireRole('ADMIN');
export const staffOnly = requireRole(...STAFF);
export const staffOrMaintenance = requireRole(...STAFF, 'MAINTENANCE_MANAGER');
export const staffOrDevice = requireRole(...STAFF, 'DEVICE');
