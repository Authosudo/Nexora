import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';
import { recordAuditLog } from '../lib/audit';

const router = Router();
router.use(authenticateToken);

const settingsSchema = z.object({
  companyName: z.string().min(1),
  legalName: z.string().default(''),
  gstNumber: z.string().default(''),
  panNumber: z.string().default(''),
  defaultGstPct: z.number().min(0).max(50),
  defaultOverheadPct: z.number().min(0).max(100),
  defaultMarginPct: z.number().min(0).max(100),
  currency: z.string().min(2),
  address: z.string().default(''),
  phone: z.string().default(''),
  email: z.string().default(''),
  paymentTerms: z.string().default(''),
  quotationTerms: z.string().default(''),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const settings = await prisma.companySetting.findUnique({
      where: { workspaceId: req.user!.workspaceId },
    });
    if (!settings) {
      res.status(404).json({ error: 'Company settings not configured yet.' });
      return;
    }

    if (req.user!.role === Role.SALES || req.user!.role === Role.VIEWER) {
      res.json({
        settings: {
          ...settings,
          defaultOverheadPct: null,
          defaultMarginPct: null,
        },
      });
      return;
    }

    res.json({ settings });
  } catch (err) {
    console.error('GET /settings error:', err);
    res.status(500).json({ error: 'Failed to load company settings.' });
  }
});

router.put('/', authorizeRoles(Role.ADMIN), async (req: Request, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload.' });
    return;
  }

  try {
    const settings = await prisma.companySetting.upsert({
      where: { workspaceId: req.user!.workspaceId },
      update: parsed.data,
      create: { workspaceId: req.user!.workspaceId, ...parsed.data },
    });
    await prisma.workspace.update({
      where: { id: req.user!.workspaceId },
      data: { name: settings.companyName },
    });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'CompanySetting',
      entityId: settings.id,
      summary: `Updated company settings (GST ${settings.defaultGstPct}%, Overhead ${settings.defaultOverheadPct}%, Margin ${settings.defaultMarginPct}%)`,
    });
    res.json({ settings });
  } catch (err) {
    console.error('PUT /settings error:', err);
    res.status(500).json({ error: 'Failed to save company settings.' });
  }
});

export default router;
