import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import cors from 'cors';
import { ENV } from './config/env';
import { setupSocketIO } from './socket/telemetry.socket';
import { TelemetrySimulator } from './services/telemetry.simulator';

// Import Modular Routes
import authRoutes from './routes/auth.routes';
import vehicleRoutes from './routes/vehicle.routes';
import driverRoutes from './routes/driver.routes';
import tripRoutes from './routes/trip.routes';
import safetyRoutes from './routes/safety.routes';
import adasRoutes from './routes/adas.routes';
import riskRoutes from './routes/risk.routes';
import analyticsRoutes from './routes/analytics.routes';
import simulationRoutes from './routes/simulation.routes';

const app = express();

// Middlewares
app.use(cors({
  origin: '*',
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request Logger (Development)
if (ENV.NODE_ENV === 'development') {
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (!req.url.includes('/status') && !req.url.includes('/health')) {
      console.log(`[${req.method}] ${req.url}`);
    }
    next();
  });
}

// REST Endpoints
app.use('/api/auth', authRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/safety', safetyRoutes);
app.use('/api/events', safetyRoutes); // Alias for compatibility with /api/events/safety
app.use('/api/adas', adasRoutes);
app.use('/api/risk', riskRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/simulation', simulationRoutes);

// Health Check
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'FleetGuard AI Backend & Real-Time Engine',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: ENV.DATABASE_URL.includes('sqlite') || ENV.DATABASE_URL.includes('file:') ? 'SQLite' : 'PostgreSQL'
  });
});

// Error Handling Middleware
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Server Error]', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message || 'An unexpected error occurred'
  });
});

// Create HTTP Server & Initialize Real-Time WebSockets
const server = http.createServer(app);
setupSocketIO(server);

// Start Server and Simulation Worker
const PORT = ENV.PORT;

server.listen(PORT, '0.0.0.0', async () => {
  console.log(`====================================================`);
  console.log(` 🛡️  FleetGuard AI Telematics Backend Running`);
  console.log(` 🚀 Port:        ${PORT}`);
  console.log(` 🌐 Health:      http://localhost:${PORT}/api/health`);
  console.log(` 📡 Socket.IO:   ws://localhost:${PORT}`);
  console.log(` 💾 Database:    ${ENV.DATABASE_URL}`);
  console.log(`====================================================`);

  // Start 10Hz Telemetry Simulation Loop
  await TelemetrySimulator.start();
});

export { app, server };
