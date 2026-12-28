import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { problem } from '../lib/http';
import { rateLimit } from '../lib/rate-limit';
import { prisma } from '../lib/prisma';
import { authenticateJwt, AuthRequest, signToken } from '../middleware/auth.middleware';
import { adminOnly } from '../middleware/rbac.middleware';

const ROLES = ['ADMIN', 'FLEET_MANAGER', 'MAINTENANCE_MANAGER', 'DRIVER'] as const;

const router = Router();
const UNKNOWN = bcrypt.hashSync('nobody', 10); // compared when the email is unknown, so both answers take equally long
const newUser = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(72), name: z.string().trim().min(1).max(80), role: z.enum(ROLES).default('FLEET_MANAGER') });
// POST /api/auth/login
router.post('/login', rateLimit(10, 60_000, (req) => `${req.ip}|${String(req.body?.email).toLowerCase()}`), async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { driver: true }
    });

    const isMatch = await bcrypt.compare(password.slice(0, 200), user?.password ?? UNKNOWN);
    if (!user || !isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);

    return res.status(200).json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        driver: user.driver
      }
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error during login' });
  }
});

// POST /api/auth/register
router.post('/register', authenticateJwt, adminOnly, async (req: Request, res: Response) => {
  try {
    const parsed = newUser.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: problem(parsed.error) });
    const { email, password, name, role } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: 'User with this email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
        role
      }
    });

    return res.status(201).json({
      message: 'User created successfully',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Internal server error during registration' });
  }
});

// POST /api/auth/refresh — keeps a long shift signed in, and picks up role changes
router.post('/refresh', authenticateJwt, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(401).json({ error: 'Session expired' });
  return res.json({ token: signToken(user), user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

// GET /api/auth/me
router.get('/me', authenticateJwt, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { driver: true }
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    return res.status(200).json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      driver: user.driver
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

export default router;
