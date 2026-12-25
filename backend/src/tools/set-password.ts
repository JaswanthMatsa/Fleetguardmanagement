/** Gives an account a new random password, shown once:  npm run set-password -- admin@fleetguard.ai */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
(async () => {
  const email = (process.argv[2] ?? '').toLowerCase().trim();
  const password = crypto.randomBytes(12).toString('base64url');
  const { count } = await prisma.user.updateMany({ where: { email }, data: { password: await bcrypt.hash(password, 10) } });
  if (!count) throw new Error(`No account "${email}"`);
  console.log(`New password for ${email}: ${password}`);
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
