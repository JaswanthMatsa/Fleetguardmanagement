import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

// GET /api/analytics/kpis
router.get('/kpis', async (_req: Request, res: Response) => {
  try {
    const totalVehicles = await prisma.vehicle.count();
    const activeVehicles = await prisma.vehicle.count({ where: { status: 'ACTIVE' } });
    const activeMissions = await prisma.trip.count({ where: { status: 'IN_PROGRESS' } });
    
    // Safety incidents today
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const incidentsToday = await prisma.driverSafetyEvent.count({
      where: { createdAt: { gte: startOfDay } }
    });

    const criticalIncidents = await prisma.driverSafetyEvent.count({
      where: { severity: 'CRITICAL', createdAt: { gte: startOfDay } }
    });

    // Fleet average health score
    const avgHealthResult = await prisma.vehicle.aggregate({
      _avg: { healthScore: true }
    });
    const avgHealthScore = Math.round((avgHealthResult._avg.healthScore || 97.5) * 10) / 10;

    return res.status(200).json({
      totalVehicles,
      activeVehicles,
      activeMissions,
      incidentsToday,
      criticalIncidents,
      avgHealthScore,
      openIncidents: await prisma.driverSafetyEvent.count({ where: { status: 'OPEN' } })
    });
  } catch (error: any) {
    console.error('Fetch KPIs error:', error);
    return res.status(500).json({ error: 'Failed to fetch analytics KPIs' });
  }
});

// GET /api/analytics/drivers
router.get('/drivers', async (_req: Request, res: Response) => {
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
    return res.status(500).json({ error: 'Failed to fetch driver performance metrics' });
  }
});

// GET /api/analytics/trend?days=7 — recorded incidents per day
router.get('/trend', async (req: Request, res: Response) => {
  try {
    const days = Math.min(30, Math.max(1, parseInt(String(req.query.days ?? 7), 10) || 7));
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

    const buckets = Array.from({ length: days }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { key: key(d), date: d.toISOString(), warning: 0, critical: 0 };
    });
    const byKey = new Map(buckets.map((b) => [b.key, b]));
    const events = await prisma.driverSafetyEvent.findMany({
      where: { createdAt: { gte: start }, severity: { in: ['WARNING', 'CRITICAL'] } },
      select: { createdAt: true, severity: true }
    });
    for (const ev of events) {
      const bucket = byKey.get(key(ev.createdAt));
      if (bucket) bucket[ev.severity === 'CRITICAL' ? 'critical' : 'warning']++;
    }
    return res.status(200).json(buckets.map(({ key: _key, ...rest }) => rest));
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch trend data' });
  }
});

export default router;
