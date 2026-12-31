import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { hasPermission } from '../lib/permissions';

const router = Router();
router.use(authenticateToken);

router.get('/summary', async (req: Request, res: Response) => {
  const workspaceId = req.user!.workspaceId;
  try {
    const [enquiries, quotationCount, materialCount, activeUsers] = await Promise.all([
      prisma.enquiry.findMany({
        where: { workspaceId },
        select: { status: true, finalTotalPrice: true, profitMarginPct: true },
      }),
      prisma.quotation.count({ where: { enquiry: { workspaceId } } }),
      prisma.material.count({ where: { workspaceId } }),
      prisma.user.count({ where: { workspaceId, isActive: true } }),
    ]);

    const canSeeMargins = hasPermission(req.user!.role, 'costing:view_edit');
    const canSeePipelineValue = req.user!.role !== Role.VIEWER;

    const pipelineValue = canSeePipelineValue
      ? enquiries.reduce((sum, e) => sum + e.finalTotalPrice, 0)
      : null;

    const avgMarginPct =
      canSeeMargins && enquiries.length > 0
        ? Math.round(
            (enquiries.reduce((sum, e) => sum + e.profitMarginPct, 0) / enquiries.length) * 10
          ) / 10
        : null;

    res.json({
      totalEnquiries: enquiries.length,
      quotedCount: quotationCount,
      materialCount,
      activeUsers,
      pipelineValue,
      avgMarginPct,
      statusBreakdown: {
        DRAFT: enquiries.filter((e) => e.status === 'DRAFT').length,
        IN_PROGRESS: enquiries.filter((e) => e.status === 'IN_PROGRESS').length,
        COSTED: enquiries.filter((e) => e.status === 'COSTED').length,
        QUOTED: enquiries.filter((e) => e.status === 'QUOTED').length,
        WON: enquiries.filter((e) => e.status === 'WON').length,
        LOST: enquiries.filter((e) => e.status === 'LOST').length,
      },
    });
  } catch (err) {
    console.error('GET /dashboard/summary error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

export default router;
