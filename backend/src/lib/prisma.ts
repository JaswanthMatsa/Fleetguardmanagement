import { PrismaClient } from '@prisma/client';

/** One connection pool for the whole server. A pool per file would exhaust a small instance and a free database. */
export const prisma = new PrismaClient();
