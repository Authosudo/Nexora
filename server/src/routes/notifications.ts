import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

const createSchema = z.object({
  title: z.string().min(2),
  message: z.string().min(2),
  type: z.enum(['INFO', 'SUCCESS', 'WARNING', 'EMAIL', 'ENQUIRY', 'QUOTATION']).default('INFO'),
  link: z.string().optional().nullable(),
  recipientRole: z.nativeEnum(Role).optional().nullable(),
});

router.get('/', async (req: Request, res: Response) => {
  const { workspaceId, id: userId, role } = req.user!;
  try {
    const notifications = await prisma.notification.findMany({
      where: {
        workspaceId,
        OR: [
          { recipientId: userId },
          { recipientId: null, recipientRole: role },
          { recipientId: null, recipientRole: null },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    console.error('GET /notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid notification payload.' });
    return;
  }

  try {
    const notification = await prisma.notification.create({
      data: {
        workspaceId: req.user!.workspaceId,
        title: parsed.data.title,
        message: parsed.data.message,
        type: parsed.data.type,
        link: parsed.data.link ?? null,
        recipientRole: parsed.data.recipientRole ?? null,
      },
    });
    res.status(201).json({ notification });
  } catch (err) {
    console.error('POST /notifications error:', err);
    res.status(500).json({ error: 'Failed to create notification.' });
  }
});

router.patch('/:id/read', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { workspaceId, id: userId, role } = req.user!;
  try {
    const existing = await prisma.notification.findFirst({
      where: {
        id,
        workspaceId,
        OR: [
          { recipientId: userId },
          { recipientId: null, recipientRole: role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });
    if (!existing) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    const notification = await prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
    res.json({ notification });
  } catch (err) {
    console.error('PATCH /notifications/:id/read error:', err);
    res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

router.post('/read-all', async (req: Request, res: Response) => {
  const { workspaceId, id: userId, role } = req.user!;
  try {
    await prisma.notification.updateMany({
      where: {
        workspaceId,
        isRead: false,
        OR: [
          { recipientId: userId },
          { recipientId: null, recipientRole: role },
          { recipientId: null, recipientRole: null },
        ],
      },
      data: { isRead: true },
    });
    res.json({ success: true });
  } catch (err) {
    console.error('POST /notifications/read-all error:', err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { workspaceId, id: userId, role } = req.user!;
  try {
    const existing = await prisma.notification.findFirst({
      where: {
        id,
        workspaceId,
        OR: [
          { recipientId: userId },
          { recipientId: null, recipientRole: role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });
    if (!existing) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    await prisma.notification.delete({ where: { id } });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /notifications/:id error:', err);
    res.status(500).json({ error: 'Failed to delete notification.' });
  }
});

export default router;
