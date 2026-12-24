import { Router, Request, Response } from 'express';
import { requireRole, staffOnly, STAFF } from '../middleware/rbac.middleware';
import { PrismaClient } from '@prisma/client';
import { sendTripReport } from '../services/report.service';
import { OSRMService } from '../services/osrm.service';
import { AuthRequest } from '../middleware/auth.middleware';

const router = Router();
const prisma = new PrismaClient();

// Drivers only ever see their own trips.
const tripScope = (req: AuthRequest) => (req.user?.role === 'DRIVER' ? { driver: { userId: req.user.id } } : {});
const tripReaders = requireRole(...STAFF, 'DRIVER');

// GET /api/trips
router.get('/', tripReaders, async (req: AuthRequest, res: Response) => {
  try {
    const { status } = req.query;
    const where: any = tripScope(req);
    if (status && typeof status === 'string') {
      where.status = status;
    }

    const trips = await prisma.trip.findMany({
      where,
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        },
        _count: {
          select: { driverSafetyEvents: true, telemetry: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.status(200).json(trips);
  } catch (error: any) {
    console.error('Fetch trips error:', error);
    return res.status(500).json({ error: 'Failed to fetch trips' });
  }
});

// GET /api/trips/active
router.get('/active', tripReaders, async (req: AuthRequest, res: Response) => {
  try {
    const activeTrip = await prisma.trip.findFirst({
      where: { status: 'IN_PROGRESS', ...tripScope(req) },
      orderBy: { startedAt: 'desc' },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        },
        driverSafetyEvents: {
          orderBy: { createdAt: 'desc' },
          take: 5
        }
      }
    });

    if (!activeTrip) {
      return res.status(404).json({ message: 'No active mission currently in progress' });
    }

    let parsedGeometry: [number, number][] = [];
    try {
      parsedGeometry = JSON.parse(activeTrip.routeGeometry);
    } catch {
      parsedGeometry = [];
    }

    return res.status(200).json({
      ...activeTrip,
      parsedGeometry
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch active trip' });
  }
});

// GET /api/trips/:id/report — PDF
router.get('/:id/report', tripReaders, async (req: AuthRequest, res: Response) => {
  try {
    const trip = await prisma.trip.findFirst({
      where: { id: req.params.id, ...tripScope(req) },
      include: {
        vehicle: true,
        driver: { include: { user: { select: { name: true } } } },
        driverSafetyEvents: { orderBy: { createdAt: 'desc' } }
      }
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    const s = await prisma.vehicleTelemetry.aggregate({ where: { tripId: trip.id }, _avg: { speed: true }, _max: { speed: true } });
    return sendTripReport(res, trip, { avg: s._avg.speed, max: s._max.speed });
  } catch (error: any) {
    console.error('Trip report error:', error);
    return res.status(500).json({ error: 'Report failed' });
  }
});

// GET /api/trips/:id
router.get('/:id', tripReaders, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const trip = await prisma.trip.findFirst({
      where: { id, ...tripScope(req) },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        },
        driverSafetyEvents: {
          orderBy: { createdAt: 'desc' }
        },
        telemetry: {
          orderBy: { timestamp: 'desc' },
          take: 100
        }
      }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Trip not found' });
    }

    let parsedGeometry: [number, number][] = [];
    try {
      parsedGeometry = JSON.parse(trip.routeGeometry);
    } catch {
      parsedGeometry = [];
    }

    return res.status(200).json({
      ...trip,
      parsedGeometry
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch trip details' });
  }
});

// POST /api/trips
router.post('/', staffOnly, async (req: Request, res: Response) => {
  try {
    const {
      vehicleId,
      driverId,
      origin,
      destination,
      originLatitude,
      originLongitude,
      destinationLatitude,
      destinationLongitude
    } = req.body;

    if (!vehicleId || !driverId || !origin || !destination) {
      return res.status(400).json({ error: 'vehicleId, driverId, origin, and destination are required' });
    }

    const origLat = originLatitude || 12.9716;
    const origLng = originLongitude || 77.5946;
    const destLat = destinationLatitude || 19.0760;
    const destLng = destinationLongitude || 72.8777;

    const route = await OSRMService.getRoute(origLat, origLng, destLat, destLng);

    const trip = await prisma.trip.create({
      data: {
        vehicleId,
        driverId,
        origin,
        destination,
        originLatitude: origLat,
        originLongitude: origLng,
        destinationLatitude: destLat,
        destinationLongitude: destLng,
        routeGeometry: JSON.stringify(route.coordinates),
        distance: route.distanceKm,
        estimatedDuration: route.durationHours,
        status: 'IN_PROGRESS',
        startedAt: new Date()
      }
    });

    return res.status(201).json(trip);
  } catch (error: any) {
    console.error('Create trip error:', error);
    return res.status(500).json({ error: 'Failed to create trip: ' + error.message });
  }
});

// PATCH /api/trips/:id/status
router.patch('/:id/status', staffOnly, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    const data: any = { status };
    if (status === 'COMPLETED') {
      data.completedAt = new Date();
    }

    const updated = await prisma.trip.update({
      where: { id },
      data
    });

    return res.status(200).json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to update trip status' });
  }
});

export default router;
