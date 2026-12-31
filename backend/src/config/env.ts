import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend folder or root
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const secret = process.env.JWT_SECRET ?? '';
if (process.env.NODE_ENV === 'production' && (secret.length < 32 || secret.startsWith('replace-with'))) {
  throw new Error('JWT_SECRET must be a random value of at least 32 characters in production');
}

// Prisma sizes its pool by the CPUs it sees, and a shared host shows it all of its own. Five are plenty for one server.
if (process.env.DATABASE_URL?.startsWith('postgres') && !process.env.DATABASE_URL.includes('connection_limit=')) {
  process.env.DATABASE_URL += `${process.env.DATABASE_URL.includes('?') ? '&' : '?'}connection_limit=5&pool_timeout=20&connect_timeout=15`;
}

// Hosting runs on UTC. "Night", "today" and report times must follow the fleet's own clock.
process.env.TZ = process.env.FLEET_TIMEZONE || process.env.TZ || 'Asia/Kolkata';

const origins = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
/** "https://*.fleetguard.pages.dev" allows Cloudflare preview builds. The star stands for one name, never a dot. */
const toOrigin = (o: string) => (o.includes('*') ? new RegExp(`^${o.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+')}$`) : o);
const int = (v: string | undefined, fallback: number, min: number) => Math.max(min, parseInt(v ?? '', 10) || fallback);

export const ENV = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || 'file:./dev.db',
  JWT_SECRET: process.env.JWT_SECRET || 'fleetguard-super-secret-jwt-key-2026',
  /** FRONTEND_URL may list several origins, comma separated. */
  FRONTEND_ORIGINS: origins.map(toOrigin),
  /** Lets visitors look around and create their own accounts. Set to false for a private fleet. */
  OPEN_SIGNUP: process.env.OPEN_SIGNUP !== 'false',
  ML_SERVICE_URL: process.env.ML_SERVICE_URL || 'http://127.0.0.1:5001',
  ADAS_EDGE_TOKEN: process.env.ADAS_EDGE_TOKEN || '',
  MQTT_URL: process.env.MQTT_URL || '',
  MQTT_USERNAME: process.env.MQTT_USERNAME,
  MQTT_PASSWORD: process.env.MQTT_PASSWORD,
  ALERT_WEBHOOK_URL: process.env.ALERT_WEBHOOK_URL || '',
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || '',
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || '',
  TWILIO_FROM: process.env.TWILIO_FROM || '',
  ALERT_SMS_TO: process.env.ALERT_SMS_TO || '',
  SENDGRID_API_KEY: process.env.SENDGRID_API_KEY || '',
  ALERT_EMAIL_FROM: process.env.ALERT_EMAIL_FROM || '',
  ALERT_EMAIL_TO: process.env.ALERT_EMAIL_TO || '',
  ADAS_SERVICE_URL: process.env.ADAS_SERVICE_URL || 'http://localhost:5050',
  OSRM_BASE_URL: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  /** Finds rest areas and fuel stations. Set to an empty value to use towns only. */
  OVERPASS_URL: process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter',
  /** Trip planner. A free openrouteservice key takes the load off the public OSRM server; the key never reaches the browser. */
  ORS_API_KEY: process.env.ORS_API_KEY || '',
  ORS_URL: process.env.ORS_URL || 'https://api.heigit.org/openrouteservice',
  PHOTON_URL: process.env.PHOTON_URL || 'https://photon.komoot.io',
  WEATHER_URL: process.env.WEATHER_URL || 'https://api.open-meteo.com',
  OSRM_DAILY_LIMIT: int(process.env.OSRM_DAILY_LIMIT, 800, 0),
  OVERPASS_DAILY_LIMIT: int(process.env.OVERPASS_DAILY_LIMIT, 90, 0),
  TELEMETRY_INTERVAL_MS: 100, // 10Hz
  /** Send every Nth simulated reading to browsers. Safety checks keep their own pace. */
  BROADCAST_EVERY: int(process.env.BROADCAST_EVERY, 1, 1),
  /** Rest the simulation while no browser is connected, which saves a free instance's small CPU share. */
  SIM_PAUSE_WHEN_IDLE: process.env.SIM_PAUSE_WHEN_IDLE === 'true',
  /** Delete telemetry and forecast logs older than this. 0 keeps everything. */
  RETENTION_DAYS: process.env.RETENTION_DAYS === undefined ? 0 : Math.max(0, parseInt(process.env.RETENTION_DAYS, 10) || 0)
};
