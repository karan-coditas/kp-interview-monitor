import type { PrismaClient } from '@ivms/db';

export interface AuditParams {
  prisma: PrismaClient;
  actorId: string;
  entity: string;
  entityId: string;
  action: 'CREATE' | 'UPDATE' | 'DEACTIVATE' | 'DELETE' | 'ACTIVATE';
  before?: object | null;
  after?: object | null;
}

export function writeAuditLog({
  prisma,
  actorId,
  entity,
  entityId,
  action,
  before,
  after,
}: AuditParams) {
  return prisma.adminAuditLog.create({
    data: {
      actorId,
      entity,
      entityId,
      action,
      before: (before as object) ?? undefined,
      after: (after as object) ?? undefined,
    },
  });
}
