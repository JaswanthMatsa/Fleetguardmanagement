import { Router, Request, Response } from 'express';
import { ENV } from '../config/env';
import { adminOnly } from '../middleware/rbac.middleware';
import { AlertDispatchService } from '../services/alert-dispatch.service';
import { MqttIngestService } from '../services/mqtt-ingest.service';

const router = Router();

router.get('/status', (_req: Request, res: Response) => {
  res.json({
    channels: AlertDispatchService.channels(),
    recent: AlertDispatchService.recent(),
    mqtt: MqttIngestService.status(),
    deviceToken: Boolean(ENV.ADAS_EDGE_TOKEN)
  });
});

router.post('/test', adminOnly, async (_req: Request, res: Response) => {
  if (AlertDispatchService.channels().length === 0) return res.status(400).json({ error: 'No alert channel configured' });
  return res.json({ results: await AlertDispatchService.send('FleetGuard test alert') });
});

export default router;
