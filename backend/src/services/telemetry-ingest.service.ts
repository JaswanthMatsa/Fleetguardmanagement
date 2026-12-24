import { z } from 'zod';
import { TelemetrySimulator } from './telemetry.simulator';

const num = (min: number, max: number) => z.coerce.number().min(min).max(max);

/** One reading from a GPS tracker, OBD-II dongle or CAN gateway. Short names (lat, lng, fuel) are accepted. */
export const telemetrySchema = z.preprocess(
  (raw: any) =>
    raw && typeof raw === 'object'
      ? { ...raw, latitude: raw.latitude ?? raw.lat, longitude: raw.longitude ?? raw.lng, fuelLevel: raw.fuelLevel ?? raw.fuel }
      : raw,
  z.object({
    vehicleId: z.string().min(1),
    latitude: num(-90, 90),
    longitude: num(-180, 180),
    speed: num(0, 250).optional(),
    heading: num(0, 360).optional(),
    rpm: num(0, 10000).transform(Math.round).optional(),
    engineTemp: num(-50, 250).optional(),
    fuelLevel: num(0, 100).optional(),
    batteryVoltage: num(0, 60).optional(),
    steerRate: num(-720, 720).transform(Math.abs).optional(),
    latAccel: num(-3, 3).transform(Math.abs).optional()
  })
);

export type IngestResult = { ok: true; telemetry: unknown } | { ok: false; status: number; error: string };

export const ingestTelemetry = async (raw: unknown): Promise<IngestResult> => {
  const parsed = telemetrySchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, status: 400, error: `${issue.path.join('.') || 'body'}: ${issue.message}` };
  }
  const { vehicleId, ...reading } = parsed.data;
  const telemetry = await TelemetrySimulator.ingestLiveGps(vehicleId, reading);
  return telemetry ? { ok: true, telemetry } : { ok: false, status: 404, error: `Vehicle ${vehicleId} not found` };
};
