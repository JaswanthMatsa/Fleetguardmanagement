import { Router, Request, Response } from 'express';
import { adminOnly, staffOnly, staffOrMaintenance } from '../middleware/rbac.middleware';
import { PrismaClient } from '@prisma/client';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const prisma = new PrismaClient();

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
          take: 1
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
          take: 5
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
    const { plateNumber, model, manufacturer, healthScore, fuelLevel, driverId, status } = req.body;

    if (!plateNumber || !model) {
      return res.status(400).json({ error: 'Plate number and model are required' });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
        plateNumber: plateNumber.toUpperCase().trim(),
        model,
        manufacturer: manufacturer || 'Volvo Trucks',
        healthScore: healthScore !== undefined ? parseFloat(healthScore) : 98.0,
        fuelLevel: fuelLevel !== undefined ? parseFloat(fuelLevel) : 85.0,
        driverId: driverId || null,
        status: status || 'ACTIVE'
      }
    });

    return res.status(201).json(vehicle);
  } catch (error: any) {
    console.error('Create vehicle error:', error);
    return res.status(500).json({ error: 'Failed to create vehicle: ' + error.message });
  }
});

// PATCH /api/vehicles/:id
router.patch('/:id', staffOrMaintenance, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, healthScore, fuelLevel, driverId, model, manufacturer } = req.body;

    const data: any = {};
    if (status !== undefined) data.status = status;
    if (healthScore !== undefined) data.healthScore = parseFloat(healthScore);
    if (fuelLevel !== undefined) data.fuelLevel = parseFloat(fuelLevel);
    if (driverId !== undefined) data.driverId = driverId || null;
    if (model !== undefined) data.model = model;
    if (manufacturer !== undefined) data.manufacturer = manufacturer;

    const updated = await prisma.vehicle.update({
      where: { id },
      data
    });

    return res.status(200).json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to update vehicle' });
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
    return res.status(500).json({ error: 'Failed to delete vehicle: ' + error.message });
  }
});

export default router;
