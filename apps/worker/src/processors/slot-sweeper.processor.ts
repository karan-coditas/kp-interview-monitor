import type { Processor } from 'bullmq';
import type { PrismaClient } from '@ivms/db';
import type { Logger } from 'pino';
import { NOTIFICATION_TYPES, SOCKET_EVENTS } from '@ivms/shared';
import type { SocketEmitter } from '../socket-emitter';

export interface SlotSweeperJobData {
  runAt: string;
}

export function createSlotSweeperProcessor(
  logger: Logger,
  prisma: PrismaClient,
  emitter: SocketEmitter,
): Processor<SlotSweeperJobData> {
  return async (job) => {
    logger.info({ runAt: job.data.runAt }, 'slot-sweeper: checking for missed expiries');

    // Find slots still IN_INTERVIEW past their scheduledEnd with no expiry event (SLT-04)
    const now = new Date();
    const missedSlots = await prisma.interviewSlot.findMany({
      where: {
        status: 'IN_INTERVIEW',
        scheduledEnd: { lt: now },
      },
      select: {
        id: true,
        version: true,
        scheduledEnd: true,
        visit: {
          select: {
            id: true,
            locationId: true,
            taOwnerId: true,
            status: true,
            candidate: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
      },
    });

    if (missedSlots.length === 0) {
      logger.debug('slot-sweeper: no missed expiries');
      return;
    }

    logger.warn({ count: missedSlots.length }, 'slot-sweeper: found missed expiries, remediating');

    for (const slot of missedSlots) {
      const { locationId, taOwnerId, candidate, id: visitId } = slot.visit;
      const roomName = slot.room.name;
      const scheduledEnd = slot.scheduledEnd.toISOString();

      try {
        await prisma.$transaction([
          prisma.interviewSlot.update({
            where: { id: slot.id },
            data: { status: 'OVERTIME' },
          }),
          prisma.visit.update({
            where: { id: visitId },
            data: { status: 'OVERTIME' },
          }),
          prisma.visitEvent.create({
            data: {
              visitId,
              event: 'slot.expired',
              statusBefore: 'IN_INTERVIEW',
              statusAfter: 'OVERTIME',
              metadata: { slotId: slot.id, triggeredBy: 'sweeper', missedBy: Date.now() - slot.scheduledEnd.getTime() },
            },
          }),
        ]);

        const securityUsers = await prisma.user.findMany({
          where: { active: true, role: 'SECURITY', locationId },
          select: { id: true },
        });

        const notifBody = `${candidate.name} in ${roomName} — slot expired (caught by sweeper)`;
        await prisma.notification.createMany({
          data: [
            ...securityUsers.map((u) => ({
              userId: u.id,
              type: NOTIFICATION_TYPES.SLOT_EXPIRED,
              title: 'Slot expired — overtime',
              body: notifBody,
              metadata: { slotId: slot.id, visitId, scheduledEnd, roomName },
            })),
            {
              userId: taOwnerId,
              type: NOTIFICATION_TYPES.SLOT_EXPIRED,
              title: 'Slot expired — overtime',
              body: notifBody,
              metadata: { slotId: slot.id, visitId, scheduledEnd, roomName },
            },
          ],
        });

        const payload = { slotId: slot.id, visitId, roomName, scheduledEnd, candidateName: candidate.name };
        await Promise.all([
          emitter.toSecurity(locationId, SOCKET_EVENTS.SLOT_EXPIRED, payload),
          emitter.toUser(taOwnerId, SOCKET_EVENTS.SLOT_EXPIRED, payload),
          emitter.toAdmin(SOCKET_EVENTS.SLOT_EXPIRED, payload),
        ]);

        logger.info({ slotId: slot.id, visitId }, 'slot-sweeper: remediated missed expiry');
      } catch (err) {
        logger.error({ slotId: slot.id, err }, 'slot-sweeper: failed to remediate slot');
      }
    }
  };
}
