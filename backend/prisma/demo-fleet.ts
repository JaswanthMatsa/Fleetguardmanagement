/**
 * Gives every vehicle a driver and a trip of its own, so the fleet looks alive.
 * Only fills gaps and can be run again safely:  npm run demo:fleet
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { PRESET_CORRIDORS } from '../src/services/osrm.service';

const PEOPLE = [
  ['Gurpreet Gill', 'gurpreet.gill@fleetguard.ai', 'PB-10-2016-4417305', 96.1],
  ['Imran Sheikh', 'imran.sheikh@fleetguard.ai', 'GJ-01-2019-7720148', 93.7],
  ['Suresh Reddy', 'suresh.reddy@fleetguard.ai', 'TS-09-2017-3358921', 94.9]
] as const;
const ROUTES = ['bengaluru-mumbai', 'kolkata-bhubaneswar', 'chennai-hyderabad', 'delhi-jaipur'];

export const fillFleet = async (prisma: PrismaClient) => {
  const vehicles = await prisma.vehicle.findMany({ orderBy: { createdAt: 'asc' } });
  for (const [i, v] of vehicles.entries()) {
    let driverId = v.driverId;
    if (!driverId) {
      const free = await prisma.driver.findFirst({ where: { vehicles: { none: {} } }, orderBy: { createdAt: 'asc' } });
      driverId = free?.id ?? null;
      for (const [name, email, licenseNumber, safetyRating] of PEOPLE) {
        if (driverId) break;
        if (await prisma.user.findUnique({ where: { email } })) continue;
        // Random password: these accounts are for show until someone resets it.
        const password = await bcrypt.hash(crypto.randomBytes(12).toString('base64url'), 10);
        const user = await prisma.user.create({ data: { name, email, password, role: 'DRIVER' } });
        driverId = (await prisma.driver.create({ data: { userId: user.id, licenseNumber, safetyRating } })).id;
      }
      if (!driverId) continue;
      await prisma.vehicle.update({ where: { id: v.id }, data: { driverId } });
    }
    if (await prisma.trip.count({ where: { vehicleId: v.id, status: 'IN_PROGRESS' } })) continue;
    const c = PRESET_CORRIDORS.find((p) => p.id === ROUTES[i % ROUTES.length]) ?? PRESET_CORRIDORS[0];
    await prisma.trip.create({
      data: {
        vehicleId: v.id, driverId, origin: c.originName, destination: c.destinationName,
        originLatitude: c.originLat, originLongitude: c.originLng, destinationLatitude: c.destLat, destinationLongitude: c.destLng,
        routeGeometry: JSON.stringify(c.fallbackCoordinates), distance: c.distanceKm, estimatedDuration: Math.round(c.distanceKm / 6) / 10,
        status: 'IN_PROGRESS', startedAt: new Date()
      }
    });
    await prisma.driver.update({ where: { id: driverId }, data: { status: 'ON_TRIP' } });
    console.log(`${v.plateNumber}: ${c.name}`);
  }
};

if (require.main === module) {
  const prisma = new PrismaClient();
  fillFleet(prisma).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
