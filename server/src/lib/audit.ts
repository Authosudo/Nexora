import { Role } from '@prisma/client';
import { prisma } from './prisma';

interface RecordAuditInput {
  workspaceId: string;
  actorId?: string | null;
  actorEmail: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
}

export async function recordAuditLog(input: RecordAuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        workspaceId: input.workspaceId,
        actorId: input.actorId ?? null,
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
      },
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : err);
  }
}
