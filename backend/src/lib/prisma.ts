import { PrismaClient } from '@prisma/client';

/** One connection pool for the whole server. A pool per file would exhaust a small instance and a free database. */
export const prisma = new PrismaClient();

const LOST = new Set(['P1001', 'P1017', 'P2024']);
const READS = /^(find|count|aggregate|groupBy)/;
/**
 * A free database sleeps when nobody uses it and closes our connections, so the first query afterwards can fail.
 * Reads are tried again. Writes are repeated only when the database was never reached (P1001), so nothing is saved twice.
 */
prisma.$use(async (params, next) => {
  for (let wait = 500; ; wait *= 2) {
    try {
      return await next(params);
    } catch (e: any) {
      const again = LOST.has(e?.code) && (e.code === 'P1001' || READS.test(params.action));
      if (!again || wait > 4000) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
});
