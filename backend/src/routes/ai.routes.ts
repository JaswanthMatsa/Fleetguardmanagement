import { Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { rateLimit } from '../lib/rate-limit';
import type { AuthRequest } from '../middleware/auth.middleware';
import { answerLive, BuddyLang, detectLang } from '../services/buddy.service';
import { fleetContext } from '../services/fleet-context.service';
import { InterventionEngine } from '../services/intervention.engine';
import { MlClient } from '../services/ml.client';
import { sendDiagnosticReport } from '../services/report.service';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const OFFLINE = { error: 'The AI service is starting or offline. Try again in a moment.' };
const offline = (res: Response) => (e: any) => {
  if (e?.response?.status === 422) return res.status(400).json({ error: 'The question could not be read' });
  if (e?.response?.status === 404) return res.status(404).json({ error: e.response.data?.detail ?? 'Not found' });
  return res.status(503).json(OFFLINE);
};
const findVehicle = (key: string) => prisma.vehicle.findFirst({ where: { OR: [{ id: key }, { plateNumber: key }] }, select: { id: true, plateNumber: true, model: true, manufacturer: true, healthScore: true } });

const question = z.object({ question: z.string().trim().min(3).max(600), vehicleId: z.string().max(60).optional(), lang: z.enum(['en', 'hi']).optional(), topK: z.number().int().min(1).max(10).default(5) });
/** Answers from the knowledge base and this fleet's own records, with citations. */
const ask = async (q: string, vehicle: { id: string; plateNumber: string } | null, topK = 5, lang?: BuddyLang) =>
  MlClient.ask({ question: vehicle && !q.includes(vehicle.plateNumber) ? `${q} (vehicle ${vehicle.plateNumber})` : q, top_k: topK, context: await fleetContext(vehicle?.id), focus: vehicle?.plateNumber, lang });

router.get('/status', (_req, res) => { MlClient.get('/health').then((d) => res.json(d)).catch(offline(res)); });
router.get('/research', (_req, res) => { MlClient.get('/research').then((d) => res.set('Cache-Control', 'private, max-age=300').json(d)).catch(offline(res)); });

router.post('/copilot', rateLimit(20, 60_000), async (req: AuthRequest, res) => {
  const body = question.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Ask a question between 3 and 600 characters' });
  const { question: q, vehicleId, topK } = body.data;
  const lang = body.data.lang ?? detectLang(q);
  try {
    // A plate typed in the question works like picking the vehicle.
    const plates = vehicleId ? [] : (await prisma.vehicle.findMany({ select: { plateNumber: true } })).filter((v) => q.toUpperCase().includes(v.plateNumber));
    const vehicle = vehicleId || plates.length === 1 ? await findVehicle(vehicleId ?? plates[0].plateNumber) : null;
    if (vehicleId && !vehicle) return res.status(404).json({ error: 'Vehicle not found' });
    const live = await answerLive(q, lang, vehicle);
    if (live) return res.json(live);
    return res.json({ ...(await ask(q, vehicle, topK, lang)), vehicle: vehicle?.plateNumber ?? null });
  } catch (e) { return offline(res)(e); }
});

const diagnose = async (key: string) => {
  const vehicle = await findVehicle(key);
  if (!vehicle) return null;
  const live = InterventionEngine.latest(vehicle.id), state = TelemetrySimulator.getVehicleState(vehicle.id);
  const maintenance = await MlClient.get(`/maintenance/${encodeURIComponent(vehicle.plateNumber)}`);
  return {
    vehicle, maintenance,
    driverRisk: live ? { ...live.mlRisk, at: live.timestamp, trainedOn: 'simulated labels, not accident records' } : null,
    headroom: live ? { index: live.cognitiveHeadroom.cognitiveHeadroomIndex, level: live.cognitiveHeadroom.headroomLevel } : null,
    readings: state ? { speed: state.speed, engineTemp: state.engineTemp, batteryVoltage: state.batteryVoltage, fuelLevel: state.fuelLevel, rpm: state.rpm, status: state.status ?? 'IDLE' } : null
  };
};
export type Diagnosis = NonNullable<Awaited<ReturnType<typeof diagnose>>>;

router.get('/vehicles/:id/diagnostics', async (req, res) => {
  try {
    const d = await diagnose(req.params.id);
    return d ? res.json(d) : res.status(404).json({ error: 'Vehicle not found' });
  } catch (e) { return offline(res)(e); }
});

router.get('/vehicles/:id/report', rateLimit(6, 60_000), async (req: AuthRequest, res) => {
  try {
    const d = await diagnose(req.params.id);
    if (!d) return res.status(404).json({ error: 'Vehicle not found' });
    const advice = await ask('Summarise the state of this vehicle and driver, and what should be checked next', d.vehicle);
    return sendDiagnosticReport(res, d, advice);
  } catch (e) { return offline(res)(e); }
});

export default router;
