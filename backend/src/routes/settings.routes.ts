import { Response, Router } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import { AlarmLevel, BlinkService } from '../services/blink.service';

const router = Router();
const state = () => ({ level: BlinkService.getLevel(), options: BlinkService.options() });

/** How often the fatigue watch may disturb an alert driver. */
router.get('/alarm', (_req, res) => res.json(state()));
router.put('/alarm', async (req: AuthRequest, res: Response) => {
  if (!BlinkService.options().some((o) => o.id === req.body?.level)) return res.status(400).json({ error: 'Choose quiet, balanced or early' });
  try {
    await BlinkService.setLevel(req.body.level as AlarmLevel);
    return res.json(state());
  } catch {
    return res.status(500).json({ error: 'Could not be saved' });
  }
});
export default router;
