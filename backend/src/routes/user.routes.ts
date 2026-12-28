import crypto from 'crypto';
import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthRequest, revokeSessions } from '../middleware/auth.middleware';
import { adminOnly, staffOnly } from '../middleware/rbac.middleware';

const router = Router();
const schema = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email(), role: z.enum(['ADMIN', 'FLEET_MANAGER', 'MAINTENANCE_MANAGER']) });
const tempPassword = () => crypto.randomBytes(6).toString('base64url');

// GET /api/users — office staff. Drivers are managed under /api/drivers.
router.get('/', staffOnly, async (req: AuthRequest, res: Response) => {
  // People who signed up by themselves are the admin's business only.
  const users = await prisma.user.findMany({ where: { role: { notIn: req.user!.role === 'ADMIN' ? ['DRIVER'] : ['DRIVER', 'MEMBER'] } }, select: { id: true, name: true, role: true, email: req.user!.role === 'ADMIN' }, orderBy: { name: 'asc' } });
  return res.json(users);
});

// POST /api/users — the password is shown once
router.post('/', adminOnly, async (req: AuthRequest, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Name, valid email and role needed' });
  if (await prisma.user.findUnique({ where: { email: parsed.data.email } })) return res.status(409).json({ error: 'Email already in use' });
  const password = tempPassword();
  const user = await prisma.user.create({ data: { ...parsed.data, password: await bcrypt.hash(password, 10) }, select: { id: true, name: true, email: true, role: true } });
  return res.status(201).json({ ...user, tempPassword: password });
});

// POST /api/users/:id/password — new password, and the old sessions end
router.post('/:id/password', adminOnly, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'User not found' });
  const password = tempPassword();
  await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(password, 10) } });
  revokeSessions(user.id);
  return res.json({ email: user.email, tempPassword: password });
});

// PATCH /api/users/:id/role — for example, make someone who signed up a manager
router.patch('/:id/role', adminOnly, async (req: AuthRequest, res: Response) => {
  const role = z.enum(['ADMIN', 'FLEET_MANAGER', 'MAINTENANCE_MANAGER', 'MEMBER']).safeParse(req.body?.role);
  if (!role.success) return res.status(400).json({ error: 'Choose a role' });
  if (req.params.id === req.user!.id) return res.status(400).json({ error: 'You cannot change your own role' });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user || user.role === 'DRIVER') return res.status(404).json({ error: 'User not found' });
  await prisma.user.update({ where: { id: user.id }, data: { role: role.data } });
  revokeSessions(user.id); // the old session still carries the old role
  return res.json({ id: user.id, role: role.data });
});

router.delete('/:id', adminOnly, async (req: AuthRequest, res: Response) => {
  if (req.params.id === req.user!.id) return res.status(400).json({ error: 'You cannot delete yourself' });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user || user.role === 'DRIVER') return res.status(404).json({ error: 'User not found' });
  await prisma.user.delete({ where: { id: user.id } });
  revokeSessions(user.id);
  return res.json({ deleted: true });
});

export default router;
