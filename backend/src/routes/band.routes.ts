import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { BandService } from '../services/band.service';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const schema = z.object({
  vehicleId: z.string().min(1),
  heartRate: z.number().min(30).max(220).optional(),
  motion: z.number().min(0).max(16).optional(), // g, how much the wrist moved since the last message
  worn: z.boolean().optional(),
  battery: z.number().min(0).max(100).optional()
});

// POST /api/band/ingest — send about once a second; the reply says whether to vibrate
router.post('/ingest', (req: Request, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: `${parsed.error.issues[0].path.join('.') || 'body'}: ${parsed.error.issues[0].message}` });
  const { vehicleId, ...reading } = parsed.data;
  const state = TelemetrySimulator.findState(vehicleId);
  if (!state) return res.status(404).json({ error: `Vehicle ${vehicleId} not found` });
  return res.status(202).json({ buzz: BandService.ingest(state.vehicleId, reading) });
});

export default router;
