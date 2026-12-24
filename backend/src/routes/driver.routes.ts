import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { adminOnly, staffOnly, staffOrMaintenance } from '../middleware/rbac.middleware';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const router = Router();
const prisma = new PrismaClient();

// GET /api/drivers
router.get('/', staffOrMaintenance, async (_req: Request, res: Response) => {
  try {
    const drivers = await prisma.driver.findMany({
      include: {
        user: { select: { name: true, email: true } },
        vehicles: { select: { plateNumber: true, model: true } },
        _count: {
          select: { driverSafetyEvents: true, trips: true }
        }
      },
      orderBy: { safetyRating: 'desc' }
    });
    return res.status(200).json(drivers);
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch drivers: ' + error.message });
  }
});

// POST /api/drivers
router.post('/', staffOnly, async (req: Request, res: Response) => {
  try {
    const { name, email, licenseNumber, safetyRating = 95.0, status = 'AVAILABLE' } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Driver name and email are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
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
        name: name.trim(),
        password: hashedPassword,
        role: 'DRIVER'
      }
    });

    const driver = await prisma.driver.create({
      data: {
        userId: user.id,
        licenseNumber: licenseNumber ? licenseNumber.trim() : `DL-${Date.now().toString().slice(-8)}`,
        safetyRating: parseFloat(safetyRating) || 95.0,
        status: status || 'AVAILABLE'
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
    return res.status(500).json({ error: 'Failed to enroll driver: ' + error.message });
  }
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
    return res.status(500).json({ error: 'Failed to delete driver: ' + error.message });
  }
});

export default router;
