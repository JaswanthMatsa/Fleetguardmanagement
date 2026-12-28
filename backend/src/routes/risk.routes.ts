import { fail } from '../lib/http';
import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { InterventionEngine } from '../services/intervention.engine';

const router = Router();
// GET /api/risk/latest
router.get('/latest', async (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.query;
    const { activeDemoPayload } = require('./simulation.routes');
    if (activeDemoPayload && (!vehicleId || vehicleId === activeDemoPayload.vehicleId || vehicleId === activeDemoPayload.plateNumber)) {
      return res.status(200).json([activeDemoPayload]);
    }

    const vehicles = await prisma.vehicle.findMany({
      where: vehicleId ? { OR: [{ id: String(vehicleId) }, { plateNumber: String(vehicleId) }] } : { status: 'ACTIVE' },
      select: { id: true }
    });
    // Reads what the live loop last decided. Running a cycle here would feed made-up frames into the forecast.
    return res.status(200).json(vehicles.map((v) => InterventionEngine.latest(v.id)).filter(Boolean));
  } catch (error: any) {
    console.error('Fetch risk assessment error:', error);
    return res.status(500).json({ error: 'Failed to evaluate fleet risk' });
  }
});

// POST /api/risk/evaluate
router.post('/evaluate', async (req: Request, res: Response) => {
  try {
    const {
      vehicleId = 'sim-vehicle-01',
      driverId,
      ear = 0.28,
      mar = 0.15,
      steerRate = 2.5,
      latAccel = 0.05,
      rawStage = 0,
      speed = 80.0
    } = req.body;

    const assessment = await InterventionEngine.processSafetyCycle(
      vehicleId,
      driverId,
      parseFloat(ear),
      parseFloat(mar),
      parseFloat(steerRate),
      parseFloat(latAccel),
      parseInt(rawStage, 10),
      parseFloat(speed)
    );

    return res.status(200).json(assessment);
  } catch (error: any) {
    return fail(res, 'Evaluation failed', error);
  }
});

export default router;
