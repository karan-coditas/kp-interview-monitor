import type { Processor } from 'bullmq';
import type { PrismaClient } from '@ivms/db';
import type { Logger } from 'pino';
import { NOTIFICATION_TYPES, SOCKET_EVENTS } from '@ivms/shared';
import type { SocketEmitter } from '../socket-emitter';

export interface SlotExpireJobData {
  slotId: string;
  visitId: string;
  version: number;
}

export function createSlotExpireProcessor(
  logger: Logger,
  prisma: PrismaClient,
  emitter: SocketEmitter,
): Processor<SlotExpireJobData> {
  return async (job) => {
    const { slotId, visitId, version } = job.data;
    logger.info({ slotId, version }, 'slot-expire: transitioning to OVERTIME');

    // Version check: stale if slot was extended (new version) or already ended
    const slot = await prisma.interviewSlot.findUnique({
      where: { id: slotId },
      select: {
        version: true,
        status: true,
        scheduledEnd: true,
        slotNumber: true,
        visit: {
          select: {
            id: true,
            status: true,
            locationId: true,
            taOwnerId: true,
            candidate: { select: { name: true } },
            location: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
      },
    });

    if (!slot) {
      logger.warn({ slotId }, 'slot-expire: slot not found, skipping');
      return;
    }
    if (slot.version !== version) {
      logger.info({ slotId, stored: slot.version, job: version }, 'slot-expire: stale version, skipping');
      return;
    }
    if (slot.status !== 'IN_INTERVIEW') {
      logger.info({ slotId, status: slot.status }, 'slot-expire: not IN_INTERVIEW, skipping');
      return;
    }

    const { locationId, taOwnerId, candidate, id: vId } = slot.visit;
    const roomName = slot.room.name;
    const scheduledEnd = slot.scheduledEnd.toISOString();

    // Transition slot → OVERTIME, visit → OVERTIME in a transaction
    await prisma.$transaction([
      prisma.interviewSlot.update({
        where: { id: slotId },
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
          metadata: { slotId, version, triggeredBy: 'worker-job' },
        },
      }),
    ]);

    logger.info({ slotId, visitId }, 'slot-expire: transitioned to OVERTIME');

    // Persist notifications before emitting so they survive if clients are offline (US-09-07)
    const securityUsers = await prisma.user.findMany({
      where: { active: true, role: 'SECURITY', locationId },
      select: { id: true },
    });

    const adminUsers = await prisma.user.findMany({
      where: { active: true, role: 'ADMIN' },
      select: { id: true },
    });

    const notifBody = `${candidate.name} in ${roomName} — slot expired at ${scheduledEnd}`;
    await prisma.notification.createMany({
      data: [
        ...securityUsers.map((u) => ({
          userId: u.id,
          type: NOTIFICATION_TYPES.SLOT_EXPIRED,
          title: 'Slot expired — overtime',
          body: notifBody,
          metadata: { slotId, visitId, scheduledEnd, roomName },
        })),
        ...adminUsers.map((u) => ({
          userId: u.id,
          type: NOTIFICATION_TYPES.SLOT_EXPIRED,
          title: 'Slot expired — overtime',
          body: notifBody,
          metadata: { slotId, visitId, scheduledEnd, roomName },
        })),
        {
          userId: taOwnerId,
          type: NOTIFICATION_TYPES.SLOT_EXPIRED,
          title: 'Slot expired — overtime',
          body: notifBody,
          metadata: { slotId, visitId, scheduledEnd, roomName },
        },
      ],
    });

    // Real-time alerts (pinned on the security console — US-09-04)
    const payload = { slotId, visitId: vId, roomName, scheduledEnd, candidateName: candidate.name };
    await Promise.all([
      emitter.toSecurity(locationId, SOCKET_EVENTS.SLOT_EXPIRED, payload),
      emitter.toUser(taOwnerId, SOCKET_EVENTS.SLOT_EXPIRED, payload),
      emitter.toAdmin(SOCKET_EVENTS.SLOT_EXPIRED, payload),
    ]);

    logger.info({ slotId, locationId }, 'slot-expire: OVERTIME event emitted');
  };
}
