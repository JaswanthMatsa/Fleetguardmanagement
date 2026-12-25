/**
 * How early did the system warn, in a recorded volunteer session?
 *   npm run report:warning -- KA-01-EQ-9821 "2026-12-26 10:00" "2026-12-26 10:20"
 * Run the session with the camera on and no Demo, so every eye closure is a real one. Reads only.
 */
import { PrismaClient } from '@prisma/client';
import { HORIZON, warningStats } from './warning-stats';

const prisma = new PrismaClient();
(async () => {
  const [plate, a, b] = process.argv.slice(2);
  const from = new Date(a), to = new Date(b);
  if (!plate || !(from < to)) throw new Error('Usage: npm run report:warning -- PLATE "YYYY-MM-DD HH:MM" "YYYY-MM-DD HH:MM"');
  const vehicle = await prisma.vehicle.findUnique({ where: { plateNumber: plate } });
  if (!vehicle) throw new Error(`No vehicle ${plate}`);
  const range = { gte: new Date(+from - HORIZON), lte: to };
  const [logs, events] = await Promise.all([
    prisma.forecastLog.findMany({ where: { vehicleId: vehicle.id, timestamp: range, forecastActive: true, interventionAction: { not: 'NONE' } }, select: { timestamp: true } }),
    // Only the camera path records a closure time.
    prisma.driverSafetyEvent.findMany({ where: { vehicleId: vehicle.id, createdAt: { gte: from, lte: to }, stage: { gte: 2 }, closureDuration: { gt: 0 } }, select: { createdAt: true, closureDuration: true } })
  ]);
  const closures = events.map((e) => +e.createdAt - (e.closureDuration ?? 0) * 1000);
  const s = warningStats(logs.map((l) => +l.timestamp).filter((t) => t >= +from), closures, +from, +to);
  const n = (v: number | null) => (v === null ? '-' : v.toFixed(1));
  console.log(`${plate}, ${Math.round((+to - +from) / 60000)} min
Eye closures      ${s.closures}
Warned before     ${s.warnedBefore}
Missed or late    ${s.missedOrLate}
Typical lead      ${n(s.medianLeadSec)} s (median)
False alarms      ${s.falseAlarms} (${n(s.falseAlarmsPerHour)} per hour)`);
  if (s.closures < 20) console.log('Under 20 closures: too few to quote as a result.');
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
