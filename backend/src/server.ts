import http from 'http';
import { ENV } from './config/env';
import { createApp } from './app';
import { setupSocketIO } from './socket/telemetry.socket';
import { GeofenceService } from './services/geofence.service';
import { TelemetrySimulator } from './services/telemetry.simulator';
import { MqttIngestService } from './services/mqtt-ingest.service';
import { BlinkService } from './services/blink.service';
import { startRetention } from './services/retention.service';
import { AlertDispatchService } from './services/alert-dispatch.service';

const app = createApp();
const server = http.createServer(app);
setupSocketIO(server);

server.listen(ENV.PORT, '0.0.0.0', async () => {
  console.log(`FleetGuard AI backend on http://localhost:${ENV.PORT}`);
  console.log(`  Database: ${ENV.DATABASE_URL.replace(/\/\/[^@/]*@/, '//***@')}`);
  console.log(`  Alert channels: ${AlertDispatchService.channels().join(', ') || 'none'}`);
  await GeofenceService.refresh();
  await BlinkService.loadLevel();
  await TelemetrySimulator.start();
  MqttIngestService.start();
  startRetention();
});

// Render and Docker send SIGTERM before replacing the instance: finish open requests, then leave.
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});

export { app, server };
