import express, { Request, Response, NextFunction } from 'express';
import aiRoutes from './routes/ai.routes';
import settingsRoutes from './routes/settings.routes';
import { MlClient } from './services/ml.client';
import cors from 'cors';
import { ENV } from './config/env';
import { authenticateJwt, authenticateDeviceOrJwt } from './middleware/auth.middleware';
import { staffOnly, staffOrDevice, staffOrMaintenance } from './middleware/rbac.middleware';
import authRoutes from './routes/auth.routes';
import vehicleRoutes from './routes/vehicle.routes';
import driverRoutes from './routes/driver.routes';
import tripRoutes from './routes/trip.routes';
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
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    next();
  });
  app.use(cors({ origin: ENV.FRONTEND_ORIGINS }));
  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: true }));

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
      ml: MlClient.online ? 'online' : 'offline'
    });
  });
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

  // Staff
  app.use('/api/adas', authenticateJwt, staffOnly, adasRoutes);
  app.use('/api/risk', authenticateJwt, staffOnly, riskRoutes);
  app.use('/api/analytics', authenticateJwt, staffOnly, analyticsRoutes);
  app.use('/api/simulation', authenticateJwt, staffOnly, simulationRoutes);
  app.use('/api/geofences', authenticateJwt, staffOnly, geofenceRoutes);
  app.use('/api/settings', authenticateJwt, staffOnly, settingsRoutes);
  app.use('/api/notifications', authenticateJwt, staffOnly, notificationRoutes);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal server error' });
  });
  return app;
};
