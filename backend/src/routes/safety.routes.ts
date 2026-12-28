import { fail } from '../lib/http';
import { Router, Request, Response } from 'express';
import { sendSafetyReport } from '../services/report.service';
import { STAFF, staffOnly } from '../middleware/rbac.middleware';
import { z } from 'zod';
import { problem } from '../lib/http';
import { prisma } from '../lib/prisma';
import { emitSafetyAlert, SafetyAlertPayload } from '../socket/telemetry.socket';

const router = Router();
const num = (min: number, max: number) => z.coerce.number().min(min).max(max).nullish();
const eventSchema = z.object({
  vehicleId: z.string().max(60).nullish(), driverId: z.string().max(60).nullish(), tripId: z.string().max(60).nullish(),
  eventType: z.string().regex(/^[A-Za-z0-9_ -]{1,60}$/).default('DRIVER_DROWSINESS'),
  severity: z.string().toUpperCase().pipe(z.enum(['INFO', 'WARNING', 'CRITICAL'])).default('WARNING'),
  stage: z.coerce.number().int().min(0).max(3).default(2),
  earValue: num(0, 1), closureDuration: num(0, 3600), latitude: num(-90, 90), longitude: num(-180, 180)
});
// Handler function for fetching safety events
const getSafetyEvents = async (req: Request, res: Response) => {
  try {
    const { severity, stage, limit } = req.query;
    const where: any = {};

    if (severity && typeof severity === 'string') {
      where.severity = severity.toUpperCase();
    }

    if (stage !== undefined) {
      const n = parseInt(String(stage), 10);
      if (Number.isNaN(n)) return res.status(400).json({ error: 'stage must be a number' });
      where.stage = n;
    }

    const events = await prisma.driverSafetyEvent.findMany({
      where,
      include: {
        vehicle: true,
        assignee: { select: { id: true, name: true } },
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        },
        trip: {
          select: { origin: true, destination: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(500, Math.max(1, parseInt(String(limit ?? 50), 10) || 50))
    });

    return res.status(200).json(events);
  } catch (error: any) {
    console.error('Fetch safety events error:', error);
    return res.status(500).json({ error: 'Failed to fetch safety events' });
  }
};

// Handler function for receiving and broadcasting safety alerts
const recordSafetyEvent = async (req: Request, res: Response) => {
  try {
    const parsed = eventSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const {
      vehicleId,
      driverId,
      tripId,
      eventType,
      severity,
      stage,
      earValue,
      closureDuration,
      latitude,
      longitude
    } = parsed.data;

    // Auto-resolve active trip/vehicle if not provided in edge payload
    let targetVehicleId = vehicleId;
    let targetDriverId = driverId;
    let targetTripId = tripId;

    if (!targetVehicleId) {
      const activeTrip = await prisma.trip.findFirst({
        where: { status: 'IN_PROGRESS' },
        select: { id: true, vehicleId: true, driverId: true }
      });
      if (activeTrip) {
        targetVehicleId = activeTrip.vehicleId;
        targetDriverId = activeTrip.driverId;
        targetTripId = activeTrip.id;
      }
    }

    const savedEvent = await prisma.driverSafetyEvent.create({
      data: {
        vehicleId: targetVehicleId || null,
        driverId: targetDriverId || null,
        tripId: targetTripId || null,
        eventType,
        severity,
        stage,
        earValue: earValue ?? null,
        closureDuration: closureDuration ?? null,
        latitude: latitude ?? null,
        longitude: longitude ?? null
      },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { name: true, email: true } }
          }
        }
      }
    });

    // Broadcast instant safety alert over Socket.IO
    const alertPayload: SafetyAlertPayload = {
      id: savedEvent.id,
      vehicleId: targetVehicleId ?? undefined,
      driverId: targetDriverId ?? undefined,
      eventType: savedEvent.eventType,
      severity: savedEvent.severity as 'INFO' | 'WARNING' | 'CRITICAL',
      stage: savedEvent.stage,
      earValue: savedEvent.earValue || undefined,
      closureDuration: savedEvent.closureDuration || undefined,
      timestamp: savedEvent.createdAt.toISOString(),
      message: `Stage ${savedEvent.stage} ${savedEvent.severity} Alert: ${savedEvent.eventType} detected`
    };

    emitSafetyAlert(alertPayload);

    console.log(`[Safety Alert Dispatched] Stage ${savedEvent.stage} - ${savedEvent.severity} for Vehicle ${targetVehicleId}`);

    return res.status(201).json(savedEvent);
  } catch (error: any) {
    console.error('Record safety event error:', error);
    return fail(res, 'Failed to record safety event', error);
  }
};

// Handler function for updating incident status & debrief notes
const updateSafetyEvent = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, notes, assigneeId } = req.body;
    const allowedStatuses = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'ARCHIVED'];

    const data: any = {};
    if (status !== undefined) {
      const normalized = String(status).toUpperCase();
      if (!allowedStatuses.includes(normalized)) {
        return res.status(400).json({ error: `Invalid status. Allowed: ${allowedStatuses.join(', ')}` });
      }
      data.status = normalized;
      if (normalized !== 'ARCHIVED') data.resolvedAt = normalized === 'RESOLVED' ? new Date() : null; // archiving keeps the date
    }
    if (notes !== undefined) {
      data.notes = String(notes).slice(0, 4000);
    }

    if (assigneeId !== undefined) {
      const person = assigneeId && (await prisma.user.findUnique({ where: { id: String(assigneeId) }, select: { role: true } }));
      if (assigneeId && !STAFF.includes(person?.role)) return res.status(400).json({ error: 'Assign to a manager or admin' });
      data.assigneeId = assigneeId || null;
    }

    const updated = await prisma.driverSafetyEvent.update({
      where: { id },
      data,
      include: {
        vehicle: true,
        assignee: { select: { id: true, name: true } },
        driver: { include: { user: { select: { name: true, email: true } } } },
        trip: { select: { origin: true, destination: true } }
      }
    });

    return res.status(200).json(updated);
  } catch (error: any) {
    console.error('Update safety event error:', error);
    return fail(res, 'Failed to update safety event', error);
  }
};

// Handler function for exporting CSV safety audit report
const exportSafetyEventsCsv = async (_req: Request, res: Response) => {
  try {
    const events = await prisma.driverSafetyEvent.findMany({
      include: {
        vehicle: true,
        assignee: { select: { name: true } },
        driver: { include: { user: { select: { name: true } } } },
        trip: { select: { origin: true, destination: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 500
    });

    const escapeCsv = (val: unknown) => {
      const raw = String(val ?? '');
      const str = /^[=+@\t\r]|^-(?!\d)/.test(raw) ? `'${raw}` : raw; // a spreadsheet must not run a note as a formula
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = [
      'ID',
      'Timestamp',
      'Status',
      'Severity',
      'Stage',
      'EventType',
      'EAR',
      'ClosureDurationSec',
      'VehiclePlate',
      'DriverName',
      'Origin',
      'Destination',
      'AssignedTo',
      'Notes',
      'ResolvedAt'
    ];

    const rows = events.map((ev: any) =>
      [
        ev.id,
        ev.createdAt.toISOString(),
        ev.status || 'OPEN',
        ev.severity,
        ev.stage,
        ev.eventType,
        ev.earValue ?? '',
        ev.closureDuration ?? '',
        ev.vehicle?.plateNumber || '',
        ev.driver?.user?.name || '',
        ev.trip?.origin || '',
        ev.trip?.destination || '',
        ev.assignee?.name || '',
        ev.notes || '',
        ev.resolvedAt ? new Date(ev.resolvedAt).toISOString() : ''
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetguard-safety-audit.csv"');
    return res.status(200).send(csv);
  } catch (error: any) {
    console.error('Export safety CSV error:', error);
    return res.status(500).json({ error: 'Failed to export safety events' });
  }
};

// PDF for auditors: every incident in the period
const safetyReport = async (req: Request, res: Response) => {
  try {
    const days = Math.min(365, Math.max(1, parseInt(String(req.query.days ?? 30), 10) || 30));
    const events = await prisma.driverSafetyEvent.findMany({
      where: { createdAt: { gte: new Date(Date.now() - days * 86400000) } },
      include: { vehicle: true, driver: { include: { user: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' }
    });
    return sendSafetyReport(res, days, events);
  } catch (error: any) {
    console.error('Safety report error:', error);
    return res.status(500).json({ error: 'Report failed' });
  }
};
router.get('/report', staffOnly, safetyReport);

// Mount both URL paths for maximum compatibility with ADAS worker and frontend
router.get('/', staffOnly, getSafetyEvents);
router.get('/events', staffOnly, getSafetyEvents);
router.get('/export', staffOnly, exportSafetyEventsCsv);
router.get('/events/export', staffOnly, exportSafetyEventsCsv);
router.post('/', recordSafetyEvent);
router.post('/events', recordSafetyEvent);
router.post('/safety', recordSafetyEvent); // documented device path: /api/events/safety
router.patch('/:id', staffOnly, updateSafetyEvent);
router.patch('/events/:id', staffOnly, updateSafetyEvent);

export default router;
