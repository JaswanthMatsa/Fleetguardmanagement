import { fail } from '../lib/http';
import { Router, Request, Response } from 'express';
import { adminOnly, staffOnly, staffOrMaintenance } from '../middleware/rbac.middleware';
import { z } from 'zod';
import { problem } from '../lib/http';
import { TRIP_FIELDS } from '../lib/trip-fields';
import { prisma } from '../lib/prisma';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const pct = z.coerce.number().min(0).max(100);
const vehicleSchema = z.object({
  plateNumber: z.string().trim().toUpperCase().min(3).max(20),
  model: z.string().trim().min(1).max(80),
  manufacturer: z.string().trim().max(80).optional(),
  healthScore: pct.optional(),
  fuelLevel: pct.optional(),
  driverId: z.string().max(60).nullish(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'MAINTENANCE', 'STOPPED']).optional()
});
// GET /api/vehicles
router.get('/', staffOrMaintenance, async (req: Request, res: Response) => {
  try {
    const { status } = req.query;
    const where: any = {};
    if (status && typeof status === 'string') {
      where.status = status;
    }

    const vehicles = await prisma.vehicle.findMany({
      where,
      include: {
        driver: {
          include: {
            user: {
              select: { name: true, email: true }
            }
          }
        },
        trips: {
          where: { status: 'IN_PROGRESS' },
          take: 1,
          select: TRIP_FIELDS
        }
      },
      orderBy: { plateNumber: 'asc' }
    });

    // Merge live simulated state if available
    const enrichedVehicles = vehicles.map((v) => {
      const liveState = TelemetrySimulator.getVehicleState(v.id);
      return {
        ...v,
        liveTelemetry: liveState
          ? {
              speed: liveState.speed,
              rpm: liveState.rpm,
              engineTemp: liveState.engineTemp,
              fuelLevel: liveState.fuelLevel,
              batteryVoltage: liveState.batteryVoltage,
              heading: liveState.heading
            }
          : null
      };
    });

    return res.status(200).json(enrichedVehicles);
  } catch (error: any) {
    console.error('Fetch vehicles error:', error);
    return res.status(500).json({ error: 'Failed to fetch vehicles' });
  }
});

// GET /api/vehicles/:id
router.get('/:id', staffOrMaintenance, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        },
        trips: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: TRIP_FIELDS
        },
        driverSafetyEvents: {
          orderBy: { createdAt: 'desc' },
          take: 10
        },
        telemetry: {
          orderBy: { timestamp: 'desc' },
          take: 50
        }
      }
    });

    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    return res.status(200).json(vehicle);
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch vehicle details' });
  }
});

// POST /api/vehicles
router.post('/', staffOnly, async (req: Request, res: Response) => {
  try {
    const parsed = vehicleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const { plateNumber, model, manufacturer, healthScore, fuelLevel, driverId, status } = parsed.data;

    const vehicle = await prisma.vehicle.create({
      data: {
        plateNumber,
        model,
        manufacturer: manufacturer || 'Volvo Trucks',
        healthScore: healthScore ?? 98.0,
        fuelLevel: fuelLevel ?? 85.0,
        driverId: driverId || null,
        status: status || 'ACTIVE'
      }
    });

    return res.status(201).json(vehicle);
  } catch (error: any) {
    console.error('Create vehicle error:', error);
    return fail(res, 'Failed to create vehicle', error);
  }
});

// PATCH /api/vehicles/:id
router.patch('/:id', staffOrMaintenance, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parsed = vehicleSchema.omit({ plateNumber: true }).partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const data = { ...parsed.data, ...(parsed.data.driverId !== undefined && { driverId: parsed.data.driverId || null }) };

    const updated = await prisma.vehicle.update({
      where: { id },
      data
    });

    return res.status(200).json(updated);
  } catch (error: any) {
    return fail(res, 'Failed to update vehicle', error);
  }
});

// DELETE /api/vehicles/:id
router.delete('/:id', adminOnly, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!(await prisma.vehicle.findUnique({ where: { id } }))) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    // Remove dependent records if any exist without cascade
    await prisma.safetyState.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.interventionEvent.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.recoveryEvent.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.riskPrediction.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.forecastLog.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.vehicleTelemetry.deleteMany({ where: { vehicleId: id } }).catch(() => {});
    await prisma.trip.deleteMany({ where: { vehicleId: id } }).catch(() => {});

    await prisma.vehicle.delete({ where: { id } });
    return res.status(200).json({ message: 'Vehicle deleted successfully' });
  } catch (error: any) {
    console.error('Delete vehicle error:', error);
    return fail(res, 'Failed to delete vehicle', error);
  }
});

export default router;
