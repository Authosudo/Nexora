import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { AuthProvider, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';
import { sanitizeUser } from '../utils/sanitize';
import { recordAuditLog } from '../lib/audit';
import { createNotificationSafe } from '../lib/notify';

const router = Router();
router.use(authenticateToken, authorizeRoles(Role.ADMIN));

const createUserSchema = z.object({
  name: z.string().min(2, 'Full name is required.'),
  email: z.string().email('Valid work email is required.'),
  department: z.string().min(2, 'Department is required.'),
  role: z.nativeEnum(Role),
  temporaryPassword: z.string().min(6, 'Temporary password must be at least 6 characters.'),
});

const patchRoleSchema = z.object({
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      where: { workspaceId: req.user!.workspaceId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        workspaceId: true,
        name: true,
        email: true,
        authProvider: true,
        role: true,
        department: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    res.json({ users });
  } catch (err) {
    console.error('GET /users error:', err);
    res.status(500).json({ error: 'Failed to fetch team members.' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid member data.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();

  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.temporaryPassword, 10);
    const user = await prisma.user.create({
      data: {
        workspaceId: req.user!.workspaceId,
        name: parsed.data.name.trim(),
        email,
        department: parsed.data.department.trim(),
        role: parsed.data.role,
        authProvider: AuthProvider.CREDENTIALS,
        passwordHash,
        isActive: true,
      },
    });

    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_INVITED',
      entityType: 'User',
      entityId: user.id,
      summary: `Created employee login for ${user.name} (${user.email}) with role ${user.role}`,
    });

    await createNotificationSafe({
      workspaceId: req.user!.workspaceId,
      recipientRole: Role.ADMIN,
      title: 'New Team Member Added',
      message: `${user.name} (${user.role}) can now sign in with Option 1 credentials.`,
      type: 'INFO',
      link: '/team',
    });

    await createNotificationSafe({
      workspaceId: req.user!.workspaceId,
      recipientId: user.id,
      title: 'Welcome to NEXORA AI',
      message: 'Follow the guided tour and connect your Gmail notifications to stay updated.',
      type: 'SUCCESS',
      link: '/notifications',
    });

    res.status(201).json({ user: sanitizeUser(user) });
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    console.error('POST /users error:', err);
    res.status(500).json({ error: 'Failed to create team member.' });
  }
});

router.patch('/:id/role', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const parsed = patchRoleSchema.safeParse(req.body);
  if (!parsed.success || (parsed.data.role === undefined && parsed.data.isActive === undefined)) {
    res.status(400).json({ error: 'Provide a valid role and/or isActive boolean.' });
    return;
  }

  try {
    const target = await prisma.user.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!target) {
      res.status(404).json({ error: 'Team member not found in your workspace.' });
      return;
    }

    const wouldLoseAdmin =
      target.role === Role.ADMIN &&
      target.isActive &&
      (parsed.data.isActive === false ||
        (parsed.data.role !== undefined && parsed.data.role !== Role.ADMIN));

    if (wouldLoseAdmin) {
      const activeAdminCount = await prisma.user.count({
        where: { workspaceId: req.user!.workspaceId, role: Role.ADMIN, isActive: true },
      });
      if (activeAdminCount <= 1) {
        res.status(400).json({
          error: 'Cannot deactivate or demote the last active ADMIN account in this workspace.',
        });
        return;
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      },
    });

    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: parsed.data.isActive === false ? 'USER_SUSPENDED' : 'USER_UPDATED',
      entityType: 'User',
      entityId: updated.id,
      summary: `Updated ${updated.name} (${updated.role}, ${updated.isActive ? 'Active' : 'Suspended'})`,
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('PATCH /users/:id/role error:', err);
    res.status(500).json({ error: 'Failed to update team member.' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own active account.' });
    return;
  }

  try {
    const target = await prisma.user.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!target) {
      res.status(404).json({ error: 'Team member not found in your workspace.' });
      return;
    }

    if (target.role === Role.ADMIN && target.isActive) {
      const activeAdminCount = await prisma.user.count({
        where: { workspaceId: req.user!.workspaceId, role: Role.ADMIN, isActive: true },
      });
      if (activeAdminCount <= 1) {
        res.status(400).json({ error: 'Cannot delete the last active ADMIN account.' });
        return;
      }
    }

    await prisma.user.delete({ where: { id } });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: id,
      summary: `Removed team member ${target.name} (${target.email})`,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /users/:id error:', err);
    res.status(500).json({ error: 'Failed to delete team member.' });
  }
});

export default router;
