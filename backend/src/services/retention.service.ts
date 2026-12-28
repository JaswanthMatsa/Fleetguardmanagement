import { ENV } from '../config/env';
import { prisma } from '../lib/prisma';

/** Keeps a free database under its size limit. Trips and incidents are never deleted. */
export const startRetention = () => {
  if (!ENV.RETENTION_DAYS) return;
  const sweep = async () => {
    const lt = new Date(Date.now() - ENV.RETENTION_DAYS * 86_400_000);
    await prisma.vehicleTelemetry.deleteMany({ where: { timestamp: { lt } } });
    await prisma.forecastLog.deleteMany({ where: { timestamp: { lt } } });
  };
  const run = () => void sweep().catch((e) => console.warn('[retention]', e.message));
  run();
  setInterval(run, 6 * 3600_000).unref();
};
