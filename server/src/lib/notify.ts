import { Role } from '@prisma/client';
import { prisma } from './prisma';

export async function createNotificationSafe(input: {
  workspaceId: string;
  recipientId?: string | null;
  recipientRole?: Role | null;
  title: string;
  message: string;
  type?: 'INFO' | 'SUCCESS' | 'WARNING' | 'EMAIL' | 'ENQUIRY' | 'QUOTATION';
  link?: string | null;
}): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        workspaceId: input.workspaceId,
        recipientId: input.recipientId ?? null,
        recipientRole: input.recipientRole ?? null,
        title: input.title,
        message: input.message,
        type: input.type ?? 'INFO',
        link: input.link ?? null,
      },
    });
  } catch (err) {
    console.warn('Notification write skipped:', err instanceof Error ? err.message : err);
  }
}
