import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { prisma } from '../services/database';
import { authenticate, requireAdmin } from '../middleware/auth';

const router = Router();

// All admin routes require authentication and admin role
router.use(authenticate, requireAdmin);

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['ADMIN', 'USER']).default('USER')
});

const updateUserSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  role: z.enum(['ADMIN', 'USER']).optional()
});

// GET /api/admin/users - List all users with model counts
router.get('/users', async (req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        _count: {
          select: { models: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const usersWithModelCount = users.map(user => ({
      id: user.id,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      modelCount: user._count.models
    }));

    res.json(usersWithModelCount);
  } catch (error) {
    console.error('List users error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/admin/users - Create new user
router.post('/users', async (req: Request, res: Response) => {
  try {
    const { email, password, role } = createUserSchema.parse(req.body);

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already in use' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: { email, passwordHash, role },
      select: { id: true, email: true, role: true, createdAt: true }
    });

    res.status(201).json(user);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.errors });
    }
    console.error('Create user error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// PUT /api/admin/users/:id - Update user
router.put('/users/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const currentUser = req.user!;
    const updates = updateUserSchema.parse(req.body);

    // Prevent admin from demoting themselves
    if (id === currentUser.id && updates.role && updates.role !== 'ADMIN') {
      return res.status(400).json({ message: 'Cannot demote yourself' });
    }

    const updateData: Record<string, unknown> = {};

    if (updates.email) {
      const existingUser = await prisma.user.findUnique({ where: { email: updates.email } });
      if (existingUser && existingUser.id !== id) {
        return res.status(400).json({ message: 'Email already in use' });
      }
      updateData.email = updates.email;
    }

    if (updates.password) {
      updateData.passwordHash = await bcrypt.hash(updates.password, 12);
    }

    if (updates.role) {
      updateData.role = updates.role;
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      select: { id: true, email: true, role: true, createdAt: true }
    });

    res.json(user);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.errors });
    }
    console.error('Update user error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// DELETE /api/admin/users/:id - Delete user
router.delete('/users/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const currentUser = req.user!;

    // Prevent admin from deleting themselves
    if (id === currentUser.id) {
      return res.status(400).json({ message: 'Cannot delete yourself' });
    }

    await prisma.user.delete({ where: { id } });

    res.json({ message: 'User deleted' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

export default router;
