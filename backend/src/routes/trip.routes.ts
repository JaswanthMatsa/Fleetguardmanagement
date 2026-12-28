import { fail } from '../lib/http';
import { Router, Request, Response } from 'express';
import { requireRole, staffOnly, STAFF } from '../middleware/rbac.middleware';
import { z } from 'zod';
import { problem } from '../lib/http';
import { TRIP_FIELDS } from '../lib/trip-fields';
import { prisma } from '../lib/prisma';
import { sendTripReport } from '../services/report.service';
import { OSRMService } from '../services/osrm.service';
import { AuthRequest } from '../middleware/auth.middleware';

const router = Router();
const lat = z.coerce.number().min(-90).max(90).optional(), lng = z.coerce.number().min(-180).max(180).optional();
const place = z.string().trim().min(1).max(160), ref = z.string().min(1).max(60);
const tripSchema = z.object({ vehicleId: ref, driverId: ref, origin: place, destination: place, originLatitude: lat, originLongitude: lng, destinationLatitude: lat, destinationLongitude: lng });
const statusSchema = z.object({ status: z.enum(['PLANNED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED']) });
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

    // The route line alone can be 300 KB per trip, and no list shows it.
    const trips = await prisma.trip.findMany({
      where,
      take: 500,
      select: {
        ...TRIP_FIELDS,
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
      routeGeometry: undefined, // sent once, already parsed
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
      routeGeometry: undefined, // sent once, already parsed
      parsedGeometry
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch trip details' });
  }
});

// POST /api/trips
router.post('/', staffOnly, async (req: Request, res: Response) => {
  try {
    const parsed = tripSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const {
      vehicleId,
      driverId,
      origin,
      destination,
      originLatitude,
      originLongitude,
      destinationLatitude,
      destinationLongitude
    } = parsed.data;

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
    return fail(res, 'Failed to create trip', error);
  }
});

// PATCH /api/trips/:id/status
router.patch('/:id/status', staffOnly, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const { status } = parsed.data;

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
    return fail(res, 'Failed to update trip status', error);
  }
});

export default router;
