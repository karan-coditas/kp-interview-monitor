import type { Processor } from 'bullmq';
import type { PrismaClient } from '@ivms/db';
import type { Logger } from 'pino';
import { NOTIFICATION_TYPES, SOCKET_EVENTS } from '@ivms/shared';
import type { SocketEmitter } from '../socket-emitter';

export interface EodSweepJobData {
  locationId: string;
  date: string; // YYYY-MM-DD in UTC
}

export function createEodSweepProcessor(
  logger: Logger,
  prisma: PrismaClient,
  emitter: SocketEmitter,
): Processor<EodSweepJobData> {
  return async (job) => {
    const { locationId, date } = job.data;
    logger.info({ locationId, date }, 'eod-sweep: flagging open visits');

    const dayStart = new Date(date + 'T00:00:00.000Z');
    const dayEnd = new Date(date + 'T23:59:59.999Z');

    // Find visits still open (not terminal) at end of day
    const openVisits = await prisma.visit.findMany({
      where: {
        locationId,
        visitDate: { gte: dayStart, lte: dayEnd },
        status: { notIn: ['CHECKED_OUT', 'CANCELLED', 'DENIED', 'NO_SHOW'] },
      },
      select: {
        id: true,
        status: true,
        candidate: { select: { name: true } },
      },
    });

    if (openVisits.length === 0) {
      logger.debug({ locationId, date }, 'eod-sweep: no open visits');
      return;
    }

    logger.warn({ locationId, date, count: openVisits.length }, 'eod-sweep: found open visits at EOD');

    const securityUsers = await prisma.user.findMany({
      where: { active: true, role: 'SECURITY', locationId },
      select: { id: true },
    });

    const adminUsers = await prisma.user.findMany({
      where: { active: true, role: 'ADMIN' },
      select: { id: true },
    });

    for (const visit of openVisits) {
      const title = 'Visit still open at end of day';
      const body = `${visit.candidate.name} — status: ${visit.status}`;
      const metadata = { visitId: visit.id, status: visit.status, date };

      await prisma.notification.createMany({
        data: [
          ...securityUsers.map((u) => ({
            userId: u.id,
            type: NOTIFICATION_TYPES.VISIT_ARRIVED, // reuse as a generic flag; a dedicated type could be added
            title,
            body,
            metadata,
          })),
          ...adminUsers.map((u) => ({
            userId: u.id,
            type: NOTIFICATION_TYPES.VISIT_ARRIVED,
            title,
            body,
            metadata,
          })),
        ],
        skipDuplicates: true,
      });

      const payload = { visitId: visit.id, status: visit.status, date };
      await Promise.all([
        emitter.toSecurity(locationId, SOCKET_EVENTS.VISIT_UPDATED, payload),
        emitter.toAdmin(SOCKET_EVENTS.VISIT_UPDATED, payload),
      ]);
    }

    logger.info({ locationId, date, count: openVisits.length }, 'eod-sweep: notifications sent');
  };
}
