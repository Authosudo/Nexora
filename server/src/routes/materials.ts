import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';
import { recordAuditLog } from '../lib/audit';

const router = Router();
router.use(authenticateToken);

const materialSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  category: z.string().min(2),
  density: z.number().positive(),
  ratePerKg: z.number().nonnegative(),
  scrapPct: z.number().min(0).max(95),
  unit: z.string().default('kg'),
  supplier: z.string().optional().nullable(),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const materials = await prisma.material.findMany({
      where: { workspaceId: req.user!.workspaceId },
      orderBy: { code: 'asc' },
    });
    res.json({ materials });
  } catch (err) {
    console.error('GET /materials error:', err);
    res.status(500).json({ error: 'Failed to load materials master.' });
  }
});

router.post('/', authorizeRoles(Role.ADMIN, Role.ESTIMATOR), async (req: Request, res: Response) => {
  const parsed = materialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid material payload.' });
    return;
  }

  try {
    const material = await prisma.material.create({
      data: {
        ...parsed.data,
        workspaceId: req.user!.workspaceId,
        supplier: parsed.data.supplier || null,
      },
    });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'MATERIAL_CREATED',
      entityType: 'Material',
      entityId: material.id,
      summary: `Created material ${material.code} (${material.name}) at ₹${material.ratePerKg}/kg`,
    });
    res.status(201).json({ material });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'P2002') {
      res.status(409).json({ error: 'A material with this code already exists in your workspace.' });
      return;
    }
    console.error('POST /materials error:', err);
    res.status(500).json({ error: 'Failed to create material.' });
  }
});

router.patch('/:id', authorizeRoles(Role.ADMIN, Role.ESTIMATOR), async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const parsed = materialSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  try {
    const existing = await prisma.material.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Material not found.' });
      return;
    }

    const material = await prisma.material.update({
      where: { id },
      data: parsed.data,
    });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'MATERIAL_UPDATED',
      entityType: 'Material',
      entityId: material.id,
      summary: `Updated ${material.code}: ₹${material.ratePerKg}/kg, scrap ${material.scrapPct}%`,
    });
    res.json({ material });
  } catch (err) {
    console.error('PATCH /materials/:id error:', err);
    res.status(500).json({ error: 'Failed to update material.' });
  }
});

router.delete('/:id', authorizeRoles(Role.ADMIN, Role.ESTIMATOR), async (req: Request, res: Response) => {
  const id = String(req.params.id);
  try {
    const existing = await prisma.material.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Material not found.' });
      return;
    }
    await prisma.material.delete({ where: { id } });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'MATERIAL_DELETED',
      entityType: 'Material',
      entityId: id,
      summary: `Deleted material ${existing.code} (${existing.name})`,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /materials/:id error:', err);
    res.status(500).json({ error: 'Failed to delete material.' });
  }
});

export default router;
