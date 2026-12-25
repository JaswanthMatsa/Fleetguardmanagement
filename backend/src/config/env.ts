import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend folder or root
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

export const ENV = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || 'file:./dev.db',
  JWT_SECRET: process.env.JWT_SECRET || 'fleetguard-super-secret-jwt-key-2026',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  /** FRONTEND_URL may list several origins, comma separated. */
  FRONTEND_ORIGINS: (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map((o) => o.trim()),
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
  TELEMETRY_INTERVAL_MS: 100 // 10Hz
};
