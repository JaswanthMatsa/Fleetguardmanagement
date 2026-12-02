import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { InterventionEngine } from '../services/intervention.engine';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const prisma = new PrismaClient();

// GET /api/risk/latest
router.get('/latest', async (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.query;
    const { activeDemoPayload } = require('./simulation.routes');
    if (activeDemoPayload && (!vehicleId || vehicleId === activeDemoPayload.vehicleId || vehicleId === activeDemoPayload.plateNumber)) {
      return res.status(200).json([activeDemoPayload]);
    }

    const vehicles = await prisma.vehicle.findMany({
      where: vehicleId ? { id: String(vehicleId) } : { status: 'ACTIVE' },
      include: {
        driver: { include: { user: { select: { name: true, email: true } } } },
        trips: { where: { status: 'IN_PROGRESS' }, take: 1 }
      }
    });

    const assessments = [];
    for (const v of vehicles) {
      const liveState = TelemetrySimulator.getVehicleState(v.id);
      const ear = liveState ? liveState.simulatedEar : 0.30;
      const mar = liveState ? liveState.simulatedMar : 0.14;
      const steer = liveState ? liveState.steerRate : 2.0;
      const lat = liveState ? liveState.latAccel : 0.05;
      const speed = liveState ? liveState.speed : 75.0;

      const assessment = await InterventionEngine.processSafetyCycle(
        v.id,
        v.driverId || undefined,
        ear,
        mar,
        steer,
        lat,
        0,
        speed
      );
      assessments.push(assessment);
    }

    return res.status(200).json(assessments);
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
    return res.status(500).json({ error: 'Evaluation failed: ' + error.message });
  }
});

export default router;
