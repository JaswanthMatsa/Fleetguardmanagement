import 'express-async-errors'; // a rejected handler becomes a 500 instead of ending the process
import express, { Request, Response, NextFunction } from 'express';
import aiRoutes from './routes/ai.routes';
import settingsRoutes from './routes/settings.routes';
import { MlClient } from './services/ml.client';
import cors from 'cors';
import { ENV } from './config/env';
import { prisma } from './lib/prisma';
import { rateLimit } from './lib/rate-limit';
import { authenticateJwt, authenticateDeviceOrJwt } from './middleware/auth.middleware';
import { staffOnly, staffOrDevice, staffOrMaintenance } from './middleware/rbac.middleware';
import authRoutes from './routes/auth.routes';
import vehicleRoutes from './routes/vehicle.routes';
import driverRoutes from './routes/driver.routes';
import tripRoutes from './routes/trip.routes';
import journeyRoutes from './routes/journey.routes';
import safetyRoutes from './routes/safety.routes';
import adasRoutes from './routes/adas.routes';
import riskRoutes from './routes/risk.routes';
import analyticsRoutes from './routes/analytics.routes';
import simulationRoutes from './routes/simulation.routes';
import bandRoutes from './routes/band.routes';
import userRoutes from './routes/user.routes';
import telemetryRoutes from './routes/telemetry.routes';
import geofenceRoutes from './routes/geofence.routes';
import notificationRoutes from './routes/notification.routes';

export const createApp = () => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render and nginx sit in front, so req.ip is the visitor
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store', 'Strict-Transport-Security': 'max-age=31536000', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' });
    next();
  });
  app.use(cors({ origin: ENV.FRONTEND_ORIGINS }));
  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));

  if (ENV.NODE_ENV === 'development') {
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (!req.path.includes('/status') && !req.path.includes('/health')) console.log(`[${req.method}] ${req.path}`);
      next();
    });
  }

  // Public
  app.get(['/health', '/api/health'], (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'healthy',
      service: 'FleetGuard AI Backend & Real-Time Engine',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: ENV.DATABASE_URL.startsWith('file:') ? 'SQLite' : 'PostgreSQL',
      ml: MlClient.online ? 'online' : 'offline',
      commit: (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT)?.slice(0, 7)
    });
  });
  // Ready means the database answers too. The host checks /health, so a sleeping database never restarts the server.
  app.get(['/ready', '/api/ready'], rateLimit(30, 60_000), async (_req: Request, res: Response) => {
    try {
      await prisma.user.count();
      res.json({ ready: true, database: 'ok', ml: MlClient.online ? 'online' : 'offline' });
    } catch {
      res.status(503).json({ ready: false, database: 'unreachable' });
    }
  });
  // A ceiling per session, far above what the app needs. Sign-in and the copilot have tighter limits of their own.
  app.use('/api', rateLimit(600, 60_000, (req) => req.headers.authorization?.slice(-43) ?? req.ip ?? 'unknown'));
  app.use('/api/auth', authRoutes);

  app.use('/api/ai', authenticateJwt, staffOrMaintenance, aiRoutes);

  // Devices (edge token) or staff
  app.use('/api/band', authenticateDeviceOrJwt, staffOrDevice, bandRoutes);
  app.use('/api/telemetry', authenticateDeviceOrJwt, staffOrDevice, telemetryRoutes);
  app.use(['/api/safety', '/api/events'], authenticateDeviceOrJwt, staffOrDevice, safetyRoutes);

  // Signed-in users; each router narrows further by role
  app.use('/api/vehicles', authenticateJwt, vehicleRoutes);
  app.use('/api/users', authenticateJwt, userRoutes);
  app.use('/api/drivers', authenticateJwt, driverRoutes);
  app.use('/api/trips', authenticateJwt, tripRoutes);
  app.use('/api/journey', authenticateJwt, journeyRoutes);

  // Staff
  app.use('/api/adas', authenticateJwt, staffOnly, adasRoutes);
  app.use('/api/risk', authenticateJwt, staffOnly, riskRoutes);
  app.use('/api/analytics', authenticateJwt, staffOnly, analyticsRoutes);
  app.use('/api/simulation', authenticateJwt, staffOnly, simulationRoutes);
  app.use('/api/geofences', authenticateJwt, staffOnly, geofenceRoutes);
  app.use('/api/settings', authenticateJwt, staffOnly, settingsRoutes);
  app.use('/api/notifications', authenticateJwt, staffOnly, notificationRoutes);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (!err.status || err.status >= 500) console.error('[Server Error]', err?.message ?? err);
    if (res.headersSent) return res.end();
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal server error' });
  });
  return app;
};
