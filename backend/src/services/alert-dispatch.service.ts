import axios from 'axios';
import { ENV } from '../config/env';
import type { SafetyAlertPayload } from '../socket/telemetry.socket';
import type { FullSafetyAssessment } from './intervention.engine';

export interface DispatchRecord {
  at: string;
  channel: string;
  ok: boolean;
  message: string;
  error?: string;
}

const CRITICAL_HEADROOM = 0.3;
const COOLDOWN_MS = 5 * 60 * 1000;
const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

/** Escalates severe events outside the app by webhook (Slack compatible), Twilio SMS or SendGrid email. */
export class AlertDispatchService {
  private static lastSent = new Map<string, number>();
  private static history: DispatchRecord[] = [];

  private static senders(): Record<string, (text: string) => Promise<unknown>> {
    const out: Record<string, (text: string) => Promise<unknown>> = {};
    if (ENV.ALERT_WEBHOOK_URL) {
      out.webhook = (text) => axios.post(ENV.ALERT_WEBHOOK_URL, { text }, { timeout: 5000 });
    }
    if (ENV.TWILIO_ACCOUNT_SID && ENV.TWILIO_AUTH_TOKEN && ENV.TWILIO_FROM && ENV.ALERT_SMS_TO) {
      out.sms = (text) =>
        Promise.all(
          list(ENV.ALERT_SMS_TO).map((to) =>
            axios.post(
              `https://api.twilio.com/2010-04-01/Accounts/${ENV.TWILIO_ACCOUNT_SID}/Messages.json`,
              new URLSearchParams({ To: to, From: ENV.TWILIO_FROM, Body: text }),
              { auth: { username: ENV.TWILIO_ACCOUNT_SID, password: ENV.TWILIO_AUTH_TOKEN }, timeout: 8000 }
            )
          )
        );
    }
    if (ENV.SENDGRID_API_KEY && ENV.ALERT_EMAIL_FROM && ENV.ALERT_EMAIL_TO) {
      out.email = (text) =>
        axios.post(
          'https://api.sendgrid.com/v3/mail/send',
          {
            personalizations: [{ to: list(ENV.ALERT_EMAIL_TO).map((email) => ({ email })) }],
            from: { email: ENV.ALERT_EMAIL_FROM },
            subject: 'FleetGuard critical alert',
            content: [{ type: 'text/plain', value: text }]
          },
          { headers: { Authorization: `Bearer ${ENV.SENDGRID_API_KEY}` }, timeout: 8000 }
        );
    }
    return out;
  }

  public static channels() {
    return Object.keys(this.senders());
  }

  public static recent() {
    return this.history;
  }

  public static async send(text: string): Promise<DispatchRecord[]> {
    const records = await Promise.all(
      Object.entries(this.senders()).map(async ([channel, send]): Promise<DispatchRecord> => {
        const base = { at: new Date().toISOString(), channel, message: text };
        try {
          await send(text);
          return { ...base, ok: true };
        } catch (e: any) {
          const error = e.response ? `HTTP ${e.response.status}` : e.code || 'Send failed';
          console.warn(`[AlertDispatch] ${channel} failed: ${error}`);
          return { ...base, ok: false, error };
        }
      })
    );
    this.history = [...records, ...this.history].slice(0, 20);
    return records;
  }

  /** One message per vehicle per cooldown window, however many signals fire. */
  private static escalate(vehicleKey: string, text: string) {
    if (this.channels().length === 0) return;
    if (Date.now() - (this.lastSent.get(vehicleKey) ?? 0) < COOLDOWN_MS) return;
    this.lastSent.set(vehicleKey, Date.now());
    void this.send(text);
  }

  public static fromAlert(alert: SafetyAlertPayload) {
    if (alert.stage < 3 && alert.severity !== 'CRITICAL') return;
    this.escalate(alert.vehicleId || 'unknown', `CRITICAL: ${alert.message || alert.eventType} (${alert.timestamp})`);
  }

  public static fromAssessment(a: FullSafetyAssessment, plate: string, driver?: string) {
    const ch = a.cognitiveHeadroom.cognitiveHeadroomIndex;
    if (ch > CRITICAL_HEADROOM) return;
    this.escalate(a.vehicleId, `CRITICAL: ${plate}${driver ? ` (${driver})` : ''} headroom ${ch.toFixed(2)} at ${a.timestamp}`);
  }
}
