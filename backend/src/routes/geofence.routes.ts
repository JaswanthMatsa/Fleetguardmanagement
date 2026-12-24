import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { GeofenceService } from '../services/geofence.service';

const router = Router();
const prisma = new PrismaClient();

const zoneSchema = z.object({
  name: z.string().trim().min(1).max(60),
  polygon: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(3).max(100)
});

router.get('/', async (_req: Request, res: Response) => res.json(await GeofenceService.refresh()));

router.post('/', async (req: Request, res: Response) => {
  const parsed = zoneSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A zone needs a name and at least 3 corners' });
  try {
    const row = await prisma.geofence.create({ data: { name: parsed.data.name, polygon: JSON.stringify(parsed.data.polygon) } });
    await GeofenceService.refresh();
    return res.status(201).json({ id: row.id, ...parsed.data });
  } catch {
    return res.status(500).json({ error: 'Could not save. Run "npx prisma db push" once' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  const { count } = await prisma.geofence.deleteMany({ where: { id: req.params.id } }).catch(() => ({ count: 0 }));
  await GeofenceService.refresh();
  return count ? res.status(204).end() : res.status(404).json({ error: 'Zone not found' });
});

export default router;
