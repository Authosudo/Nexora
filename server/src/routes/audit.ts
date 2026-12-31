import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';

const router = Router();
router.use(authenticateToken, authorizeRoles(Role.ADMIN));

router.get('/', async (req: Request, res: Response) => {
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : undefined;
  const entityType = typeof req.query.entityType === 'string' ? req.query.entityType.trim() : undefined;
  const limitRaw = Number(req.query.limit ?? 100);
  const take = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 250) : 100;

  try {
    const logs = await prisma.auditLog.findMany({
      where: {
        workspaceId: req.user!.workspaceId,
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
    res.json({ logs });
  } catch (err) {
    console.error('GET /audit error:', err);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

export default router;
