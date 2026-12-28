import dotenv from 'dotenv';
import path from 'path';
import { fillFleet } from './demo-fleet';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const prisma = new PrismaClient();

// Sample realistic highway route coordinates from Bengaluru (Electronic City) to Mumbai via Pune (NH48)
const SAMPLE_ROUTE_COORDINATES = [
  [12.9716, 77.5946], // Bengaluru Origin
  [13.0827, 77.5877], // Yeshwanthpur
  [13.3409, 77.1010], // Tumkur
  [14.0200, 76.5300], // Sira
  [14.2300, 76.4000], // Hiriyur
  [14.4667, 75.9167], // Chitradurga
  [14.4687, 75.9220], // Davanagere
  [14.8000, 75.4000], // Ranebennur
  [15.1500, 75.2000], // Haveri
  [15.3647, 75.1240], // Hubballi
  [15.4589, 75.0078], // Dharwad
  [15.8497, 74.4977], // Belagavi
  [16.2900, 74.3200], // Nipani
  [16.7050, 74.2433], // Kolhapur
  [17.2777, 74.1844], // Karad
  [17.6805, 74.0183], // Satara
  [18.0000, 73.9500], // Shirwal
  [18.5204, 73.8567], // Pune
  [18.7500, 73.4000], // Lonavala
  [18.9894, 73.1175], // Navi Mumbai
  [19.0760, 72.8777]  // Mumbai Destination
];

async function main() {
  console.log('--- Starting FleetGuard AI Database Seeding ---');

  const databaseUrl = process.env.DATABASE_URL || '';
  const existingData = await Promise.all([
    prisma.user.count(),
    prisma.vehicle.count(),
    prisma.trip.count(),
    prisma.driverSafetyEvent.count()
  ]);
  const hasExistingData = existingData.some((count) => count > 0);
  if (hasExistingData && process.env.ALLOW_DEMO_RESET !== 'true') {
    if (process.env.SEED_DEMO === 'true') return console.log('This database already has data, so nothing was added or changed.');
    throw new Error(
      'Seed refused because this database already contains app data. Use a fresh local database, or set ALLOW_DEMO_RESET=true only when you intend to delete the seed-managed records.'
    );
  }
  // SEED_DEMO=true fills an empty hosted database. It can never delete anything: the check above already stopped a full one.
  if (!databaseUrl.startsWith('file:') && process.env.ALLOW_DEMO_RESET !== 'true' && process.env.SEED_DEMO !== 'true') {
    throw new Error('Demo seed is restricted to a local SQLite database. Set SEED_DEMO=true to fill an empty hosted database.');
  }

  // Clean existing tables
  await prisma.vehicleTelemetry.deleteMany();
  await prisma.driverSafetyEvent.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.user.deleteMany();

  const saltRounds = 10;
  // On a public server set SEED_PASSWORD, so that the well-known demo passwords do not work there.
  // The admin can have one of their own, so that the others can be shared with a visitor.
  const { SEED_PASSWORD, SEED_ADMIN_PASSWORD } = process.env;
  if (process.env.NODE_ENV === 'production' && !SEED_PASSWORD) console.warn('SEED_PASSWORD is not set: the demo accounts use the well-known passwords.');
  const [adminPassword, managerPassword, driverPassword] = await Promise.all(
    [SEED_ADMIN_PASSWORD || SEED_PASSWORD || 'admin123', SEED_PASSWORD || 'manager123', SEED_PASSWORD || 'driver123'].map((p) => bcrypt.hash(p, saltRounds))
  );

  // 1. Seed Users
  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@fleetguard.ai',
      password: adminPassword,
      name: 'Dr. Arjun Mehta (Fleet Director)',
      role: 'ADMIN'
    }
  });

  const managerUser = await prisma.user.create({
    data: {
      email: 'manager@fleetguard.ai',
      password: managerPassword,
      name: 'Priya Sharma (Operations Head)',
      role: 'FLEET_MANAGER'
    }
  });

  const driverUser = await prisma.user.create({
    data: {
      email: 'rajesh.kumar@fleetguard.ai',
      password: driverPassword,
      name: 'Rajesh Kumar (Senior Pilot)',
      role: 'DRIVER'
    }
  });

  console.log('Seeded Users: Admin, Fleet Manager, Driver');

  // 2. Seed Driver Profile
  const driverProfile = await prisma.driver.create({
    data: {
      userId: driverUser.id,
      licenseNumber: 'DL-04-2018-8839211',
      safetyRating: 98.4,
      status: 'ON_TRIP'
    }
  });

  // 3. Seed Commercial Vehicles
  const vehicle1 = await prisma.vehicle.create({
    data: {
      plateNumber: 'KA-01-EQ-9821',
      model: 'Volvo FH16 750 (Heavy Haul)',
      manufacturer: 'Volvo Trucks',
      status: 'ACTIVE',
      healthScore: 99.2,
      fuelLevel: 87.5,
      driverId: driverProfile.id
    }
  });

  const vehicle2 = await prisma.vehicle.create({
    data: {
      plateNumber: 'MH-12-PQ-4510',
      model: 'Tata Prima 5530.S (Express Freight)',
      manufacturer: 'Tata Motors',
      status: 'ACTIVE',
      healthScore: 94.8,
      fuelLevel: 72.0
    }
  });

  console.log(`Seeded Vehicles: ${vehicle1.plateNumber}, ${vehicle2.plateNumber}`);

  // 4. Seed Active High-Priority Mission
  const activeTrip = await prisma.trip.create({
    data: {
      vehicleId: vehicle1.id,
      driverId: driverProfile.id,
      origin: 'Bengaluru Tech Logistics Hub (KA)',
      destination: 'Jawaharlal Nehru Port Trust, Mumbai (MH)',
      originLatitude: 12.9716,
      originLongitude: 77.5946,
      destinationLatitude: 19.0760,
      destinationLongitude: 72.8777,
      routeGeometry: JSON.stringify(SAMPLE_ROUTE_COORDINATES),
      status: 'IN_PROGRESS',
      distance: 984.5,
      estimatedDuration: 17.8,
      startedAt: new Date(Date.now() - 3 * 3600 * 1000) // Started 3 hours ago
    }
  });

  // 5. Seed Initial Telemetry Points
  await prisma.vehicleTelemetry.create({
    data: {
      vehicleId: vehicle1.id,
      tripId: activeTrip.id,
      latitude: 14.4667,
      longitude: 75.9167,
      speed: 78.4,
      rpm: 2150,
      engineTemp: 89.2,
      batteryVoltage: 24.3,
      fuelLevel: 84.1,
      timestamp: new Date()
    }
  });

  // 6. Seed Sample Safety Event for Incidents Audit
  await prisma.driverSafetyEvent.create({
    data: {
      vehicleId: vehicle1.id,
      driverId: driverProfile.id,
      tripId: activeTrip.id,
      eventType: 'DRIVER_DROWSINESS',
      severity: 'WARNING',
      stage: 2,
      earValue: 0.18,
      closureDuration: 1.6,
      latitude: 14.4667,
      longitude: 75.9167,
      createdAt: new Date(Date.now() - 45 * 60 * 1000) // 45 mins ago
    }
  });

  await fillFleet(prisma);

  console.log('--- Database Seeding Complete ---');
}

main()
  .catch((e) => {
    console.error('Error during database seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
