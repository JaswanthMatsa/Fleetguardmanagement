import axios from 'axios';
import { ENV } from '../config/env';

export interface RiskInput {
  speed: number; ear: number; mar: number; steer_rate: number; lat_accel: number;
  session_hours: number; engine_temp: number; hour_of_day: number; cumulative_strain: number;
}
export interface Contribution { feature?: string; factor: string; value?: number; impact: number; status: string }
export interface MlRisk {
  riskProbability: number;
  riskScorePct: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  recommendedAction: string;
  featureContributions: Contribution[];
  /** model: LightGBM with SHAP. formula: the hand-set rule, used when the ML service is offline. */
  source: 'model' | 'formula';
  baseValue: number | null;
}

const REFRESH_MS = 1000;
const STALE_MS = 10_000;
const RETRY_MS = 5000;
const http = axios.create({ baseURL: ENV.ML_SERVICE_URL });

const clip = (v: number) => Math.min(1, Math.max(0, v));
/** Same rule as formula() in ml/fleetguard_ml/risk_features.py. */
const parts = (x: RiskInput): [string, string, number][] => {
  const fatigue = clip((0.26 - x.ear) / 0.14), speed = clip(x.speed / 120);
  return [
    ['ear', 'Driver fatigue (eye openness)', 0.48 * fatigue + 0.14 * fatigue * speed],
    ['mar', 'Yawning (mouth openness)', 0.14 * clip((x.mar - 0.35) / 0.3)],
    ['speed', 'Highway cruising speed', 0.1 * speed],
    ['steer_rate', 'Steering and cornering', 0.14 * Math.min(1, (x.steer_rate / 35) * 0.6 + (x.lat_accel / 0.45) * 0.4)],
    ['session_hours', 'Shift duration', 0.09 * clip(x.session_hours / 10)],
    ['hour_of_day', 'Night-time factor', x.hour_of_day >= 23 || x.hour_of_day <= 5 ? 0.04 : 0],
    ['cumulative_strain', 'Earlier fatigue events', 0.03 * Math.min(1, x.cumulative_strain * 0.15)]
  ];
};

export const formulaRisk = (x: RiskInput): MlRisk => {
  const list = parts(x), p = Math.min(0.99, Math.max(0.01, list.reduce((n, [, , v]) => n + v, 0)));
  const [riskLevel, recommendedAction] = p >= 0.75 ? (['CRITICAL', 'Stop at the nearest safe place now and alert operations'] as const)
    : p >= 0.5 ? (['HIGH', 'Warn the driver and tell operations'] as const)
    : p >= 0.25 ? (['MODERATE', 'Show an advisory and keep watching'] as const) : (['LOW', 'Normal driving. No action needed'] as const);
  return {
    riskProbability: Math.round(p * 1000) / 1000, riskScorePct: Math.round(p * 1000) / 10, riskLevel, recommendedAction, source: 'formula', baseValue: null,
    featureContributions: list.map(([feature, factor, v]) => ({ feature, factor, impact: Math.round(v * 1000) / 1000, status: v > 0.08 ? 'ELEVATED' : 'NORMAL' })).sort((a, b) => b.impact - a.impact)
  };
};

/** The only door to the Python service. */
export class MlClient {
  public static online = false;
  private static downUntil = 0;
  private static cache = new Map<string, { at: number; value?: MlRisk; busy: boolean }>();

  private static async predict(x: RiskInput): Promise<MlRisk> {
    try {
      const { data } = await http.post('/predict', x, { timeout: 2500 });
      this.online = true;
      return {
        riskProbability: data.risk_probability, riskScorePct: data.risk_score_pct, riskLevel: data.risk_level, recommendedAction: data.recommended_action,
        featureContributions: data.feature_contributions ?? [], source: data.source === 'model' ? 'model' : 'formula', baseValue: data.explanation?.base_value ?? null
      };
    } catch (e) {
      this.online = false;
      this.downUntil = Date.now() + RETRY_MS;
      throw e;
    }
  }

  /** Waits for the model; falls back to the formula. For a person who asked and can wait. */
  public static score = (x: RiskInput) => this.predict(x).catch(() => formulaRisk(x));

  /** Never waits. Gives the newest model score, refreshed in the background once a second per vehicle. */
  public static live(vehicleId: string, x: RiskInput): MlRisk {
    const now = Date.now();
    const slot = this.cache.get(vehicleId) ?? { at: 0, busy: false };
    this.cache.set(vehicleId, slot);
    if (!slot.busy && now - slot.at >= REFRESH_MS && now >= this.downUntil) {
      slot.busy = true;
      this.predict(x).then((value) => { slot.value = value; slot.at = Date.now(); }).catch(() => {}).finally(() => { slot.busy = false; });
    }
    return slot.value && now - slot.at < STALE_MS ? slot.value : formulaRisk(x);
  }

  public static get = async (path: string) => (await http.get(path, { timeout: 5000 })).data;
  public static journey = async (body: object) => (await http.post('/journey', body, { timeout: 4000 })).data;
  public static ask = async (body: object) => (await http.post('/copilot', body, { timeout: 70_000 })).data;
}
