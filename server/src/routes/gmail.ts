import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { isGmailSmtpConfigured, sendEmailViaGmail } from '../lib/mailer';
import { createNotificationSafe } from '../lib/notify';
import { recordAuditLog } from '../lib/audit';

const router = Router();
router.use(authenticateToken);

const settingsSchema = z.object({
  gmailAddress: z.string().email('Enter a valid Gmail / Google Workspace address.'),
  notifyOnEnquiry: z.boolean().default(true),
  notifyOnCosted: z.boolean().default(true),
  notifyOnQuote: z.boolean().default(true),
  notifyOnTeam: z.boolean().default(true),
});

const sendEmailSchema = z.object({
  toEmail: z.string().email('Enter a valid recipient email address.'),
  subject: z.string().min(2, 'Subject is required.'),
  body: z.string().min(2, 'Message body is required.'),
});

router.get('/status', async (req: Request, res: Response) => {
  const { workspaceId, id: userId, role } = req.user!;
  try {
    const [connection, logs] = await Promise.all([
      prisma.gmailConnection.findUnique({ where: { userId } }),
      prisma.emailLog.findMany({
        where: role === Role.ADMIN ? { workspaceId } : { workspaceId, senderId: userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    res.json({
      connection,
      smtpConfigured: isGmailSmtpConfigured(),
      logs,
    });
  } catch (err) {
    console.error('GET /gmail/status error:', err);
    res.status(500).json({ error: 'Failed to load Gmail integration status.' });
  }
});

router.put('/settings', async (req: Request, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Gmail settings.' });
    return;
  }

  const { workspaceId, id: userId, email, role } = req.user!;
  try {
    const connection = await prisma.gmailConnection.upsert({
      where: { userId },
      update: { ...parsed.data, isConnected: true },
      create: {
        workspaceId,
        userId,
        ...parsed.data,
        isConnected: true,
      },
    });

    await createNotificationSafe({
      workspaceId,
      recipientId: userId,
      title: 'Gmail Connected',
      message: `Notifications linked to ${connection.gmailAddress}.`,
      type: 'EMAIL',
      link: '/notifications',
    });

    await recordAuditLog({
      workspaceId,
      actorId: userId,
      actorEmail: email,
      actorRole: role,
      action: 'GMAIL_CONNECTED',
      entityType: 'GmailConnection',
      entityId: connection.id,
      summary: `Connected Gmail notifications (${connection.gmailAddress})`,
    });

    res.json({ connection });
  } catch (err) {
    console.error('PUT /gmail/settings error:', err);
    res.status(500).json({ error: 'Failed to save Gmail settings.' });
  }
});

router.post('/disconnect', async (req: Request, res: Response) => {
  const { id: userId } = req.user!;
  try {
    await prisma.gmailConnection.deleteMany({ where: { userId } });
    res.json({ disconnected: true });
  } catch (err) {
    console.error('POST /gmail/disconnect error:', err);
    res.status(500).json({ error: 'Failed to disconnect Gmail.' });
  }
});

router.post('/send', async (req: Request, res: Response) => {
  const parsed = sendEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid email payload.' });
    return;
  }

  const { workspaceId, id: userId, email, role } = req.user!;
  try {
    const connection = await prisma.gmailConnection.findUnique({ where: { userId } });
    const senderEmail = connection?.gmailAddress ?? email;

    const delivery = await sendEmailViaGmail({
      fromDisplay: senderEmail,
      to: parsed.data.toEmail,
      subject: parsed.data.subject,
      body: parsed.data.body,
    });

    const log = await prisma.emailLog.create({
      data: {
        workspaceId,
        senderId: userId,
        senderEmail,
        toEmail: parsed.data.toEmail,
        subject: parsed.data.subject,
        bodyPreview: parsed.data.body.slice(0, 180),
        status: delivery.status,
        provider: delivery.provider,
      },
    });

    await createNotificationSafe({
      workspaceId,
      recipientId: userId,
      title: delivery.status === 'SENT' ? 'Gmail Email Sent' : 'Gmail Draft Ready',
      message: `To ${parsed.data.toEmail}: ${parsed.data.subject}`,
      type: 'EMAIL',
      link: '/notifications',
    });

    await recordAuditLog({
      workspaceId,
      actorId: userId,
      actorEmail: email,
      actorRole: role,
      action: 'EMAIL_DISPATCHED',
      entityType: 'EmailLog',
      entityId: log.id,
      summary: `${delivery.provider} (${delivery.status}) → ${parsed.data.toEmail}: ${parsed.data.subject}`,
    });

    res.status(201).json({
      log,
      status: delivery.status,
      provider: delivery.provider,
      composeUrl: delivery.composeUrl,
      error: delivery.error,
    });
  } catch (err) {
    console.error('POST /gmail/send error:', err);
    res.status(500).json({ error: 'Failed to send email.' });
  }
});

export default router;
