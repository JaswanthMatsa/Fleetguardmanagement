import { Router, Request, Response } from 'express';
import { ingestTelemetry } from '../services/telemetry-ingest.service';

const router = Router();

// POST /api/telemetry/ingest — real GPS / OBD-II / CAN readings
router.post('/ingest', async (req: Request, res: Response) => {
  try {
    const result = await ingestTelemetry(req.body);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(202).json({ success: true, telemetry: result.telemetry });
  } catch (error: any) {
    console.error('Telemetry ingest error:', error);
    return res.status(500).json({ error: 'Telemetry ingest failed' });
  }
});

export default router;
