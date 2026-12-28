import { fail } from '../lib/http';
import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { adminOnly, requireRole, STAFF, staffOnly, staffOrMaintenance } from '../middleware/rbac.middleware';
import { z } from 'zod';
import { problem } from '../lib/http';
import { prisma } from '../lib/prisma';
import bcrypt from 'bcryptjs';
import type { AuthRequest } from '../middleware/auth.middleware';
import { fitnessSchema, judge } from '../services/fitness.service';
import { BlinkService } from '../services/blink.service';
import { TelemetrySimulator } from '../services/telemetry.simulator';

const router = Router();
const driverSchema = z.object({
  name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email().max(120), licenseNumber: z.string().trim().max(40).nullish(),
  safetyRating: z.coerce.number().min(0).max(100).default(95), status: z.enum(['AVAILABLE', 'ON_TRIP', 'RESTING', 'OFF_DUTY']).default('AVAILABLE')
});
// GET /api/drivers
router.get('/', staffOrMaintenance, async (req: AuthRequest, res: Response) => {
  try {
    const seesFitness = STAFF.includes(req.user?.role ?? '');
    const drivers = await prisma.driver.findMany({
      include: {
        user: { select: { name: true, email: true } },
        vehicles: { select: { plateNumber: true, model: true } },
        // Health-related, so managers only.
        ...(seesFitness && { fitnessChecks: { orderBy: { createdAt: 'desc' as const }, take: 1, select: { result: true, medianMs: true, usualMs: true, createdAt: true } } }),
        _count: {
          select: { driverSafetyEvents: true, trips: true }
        }
      },
      orderBy: { safetyRating: 'desc' }
    });
    return res.status(200).json(drivers);
  } catch (error: any) {
    return fail(res, 'Failed to fetch drivers', error);
  }
});

// POST /api/drivers/me/fitness — the driver's own reaction check, judged here rather than on the phone
router.post('/me/fitness', requireRole('DRIVER'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = fitnessSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check not complete' });
    const driver = await prisma.driver.findUnique({ where: { userId: req.user!.id }, select: { id: true } });
    if (!driver) return res.status(404).json({ error: 'Driver not found' });
    if (TelemetrySimulator.isDriving(driver.id)) return res.status(409).json({ error: 'Stop before taking the check' });
    const past = await prisma.fitnessCheck.findMany({ where: { driverId: driver.id, result: 'READY' }, orderBy: { createdAt: 'desc' }, take: 10, select: { medianMs: true } });
    const verdict = judge(parsed.data, past.map((p) => p.medianMs));
    await prisma.fitnessCheck.create({ data: { driverId: driver.id, ...verdict } });
    BlinkService.checked(driver.id, verdict.result === 'TIRED');
    return res.status(201).json(verdict);
  } catch (error: any) {
    console.error('Fitness check error:', error);
    return res.status(500).json({ error: 'Could not save the check' });
  }
});

// POST /api/drivers
router.post('/', staffOnly, async (req: Request, res: Response) => {
  try {
    const parsed = driverSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const { name, email: cleanEmail, licenseNumber, safetyRating, status } = parsed.data;

    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      return res.status(400).json({ error: 'A user with this email address already exists.' });
    }

    // Shown once to whoever enrols the driver; only the hash is stored.
    const tempPassword = crypto.randomBytes(6).toString('base64url');
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    const user = await prisma.user.create({
      data: {
        email: cleanEmail,
        name,
        password: hashedPassword,
        role: 'DRIVER'
      }
    });

    const driver = await prisma.driver.create({
      data: {
        userId: user.id,
        licenseNumber: licenseNumber || `DL-${Date.now().toString().slice(-8)}`,
        safetyRating,
        status
      },
      include: {
        user: { select: { name: true, email: true } },
        vehicles: { select: { plateNumber: true, model: true } },
        _count: { select: { driverSafetyEvents: true, trips: true } }
      }
    });

    return res.status(201).json({ ...driver, tempPassword });
  } catch (error: any) {
    console.error('Create driver error:', error);
    return fail(res, 'Failed to enroll driver', error);
  }
});

// DELETE /api/drivers/:id/blinks — forget what was learned and start again
router.delete('/:id/blinks', staffOnly, async (req: Request, res: Response) => {
  await BlinkService.relearn(req.params.id);
  return res.json({ relearning: true });
});

// DELETE /api/drivers/:id
router.delete('/:id', adminOnly, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const driver = await prisma.driver.findUnique({
      where: { id }
    });

    if (!driver) {
      return res.status(404).json({ error: 'Driver not found' });
    }

    // Disassociate vehicles assigned to this driver
    await prisma.vehicle.updateMany({
      where: { driverId: id },
      data: { driverId: null }
    });

    // Delete driver record
    await prisma.driver.delete({
      where: { id }
    });

    // Delete associated user record
    await prisma.user.delete({
      where: { id: driver.userId }
    }).catch(() => {});

    return res.status(200).json({ message: 'Driver and pilot credentials deleted successfully.' });
  } catch (error: any) {
    console.error('Delete driver error:', error);
    return fail(res, 'Failed to delete driver', error);
  }
});

export default router;
