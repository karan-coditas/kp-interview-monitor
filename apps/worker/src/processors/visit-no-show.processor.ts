import type { Processor } from 'bullmq';
import type { PrismaClient } from '@ivms/db';
import type { Logger } from 'pino';

export interface NoShowJobData {
  visitId: string;
  graceMinutes: number;
}

export function createVisitNoShowProcessor(
  logger: Logger,
  prisma: PrismaClient,
): Processor<NoShowJobData> {
  return async (job) => {
    const { visitId } = job.data;
    logger.info({ visitId }, 'visit-no-show: checking visit status');

    const visit = await prisma.visit.findUnique({ where: { id: visitId } });
    if (!visit) {
      logger.warn({ visitId }, 'visit-no-show: visit not found, skipping');
      return;
    }

    if (visit.status !== 'SCHEDULED') {
      logger.info({ visitId, status: visit.status }, 'visit-no-show: not SCHEDULED, skipping');
      return;
    }

    await prisma.$transaction([
      prisma.visit.update({
        where: { id: visitId },
        data: { status: 'NO_SHOW', noShowAt: new Date() },
      }),
      prisma.visitEvent.create({
        data: {
          visitId,
          event: 'visit.no_show',
          statusBefore: 'SCHEDULED',
          statusAfter: 'NO_SHOW',
          metadata: { triggeredBy: 'worker-job' },
        },
      }),
    ]);

    logger.info({ visitId }, 'visit-no-show: visit transitioned to NO_SHOW');
  };
}
