import { Router, Request, Response } from 'express';
import axios from 'axios';
import { z } from 'zod';
import { adminOnly } from '../middleware/rbac.middleware';
import { AdasProxyService } from '../services/adas.proxy';
import { ENV } from '../config/env';

const router = Router();

const offline = (res: Response) => res.status(503).json({ error: 'Camera worker offline' });

router.get('/status', async (_req: Request, res: Response) => {
  return res.status(200).json(await AdasProxyService.getStatus());
});

router.post(['/toggle_camera', '/toggle-camera', '/toggle', '/camera/toggle'], async (req: Request, res: Response) => {
  try {
    return res.status(200).json(await AdasProxyService.toggleCamera(req.body?.enabled));
  } catch {
    return offline(res);
  }
});

router.post(
  ['/inject_drowsiness', '/inject-drowsiness', '/trigger_drowsiness', '/drowsiness/inject'],
  async (req: Request, res: Response) => {
    try {
      return res.status(200).json(await AdasProxyService.injectDrowsiness(parseFloat(req.body?.duration) || 4.0));
    } catch {
      return offline(res);
    }
  }
);

router.post('/reset_drowsiness', async (_req: Request, res: Response) => {
  try {
    return res.status(200).json(await AdasProxyService.resetDrowsiness());
  } catch {
    return offline(res);
  }
});

const configSchema = z.object({
  ear_threshold: z.number().min(0.1).max(0.4),
  closure_warning_sec: z.number().min(0.3).max(10)
});

router.post('/config', adminOnly, async (req: Request, res: Response) => {
  const parsed = configSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'EAR must be 0.10–0.40 and closure 0.3–10 s' });
  try {
    return res.status(200).json(await AdasProxyService.updateConfig(parsed.data));
  } catch {
    return offline(res);
  }
});

// GET /api/adas/stream (MJPEG Stream Proxy)
router.get('/stream', async (req: Request, res: Response) => {
  try {
    const streamUrl = `${ENV.ADAS_SERVICE_URL}/video_feed`;
    const response = await axios({
      method: 'GET',
      url: streamUrl,
      responseType: 'stream',
      timeout: 5000
    });

    res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=frame');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    response.data.pipe(res);
    response.data.on('error', () => res.end());
    res.on('close', () => response.data.destroy());
  } catch (error: any) {
    res.status(502).json({ error: 'Edge ADAS video stream unavailable at ' + ENV.ADAS_SERVICE_URL });
  }
});

export default router;
