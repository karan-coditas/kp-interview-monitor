import type { Processor } from 'bullmq';
import type { PrismaClient } from '@ivms/db';
import type { Logger } from 'pino';
import { NOTIFICATION_TYPES, SOCKET_EVENTS } from '@ivms/shared';
import type { SocketEmitter } from '../socket-emitter';

export interface SlotWarnJobData {
  slotId: string;
  visitId: string;
  version: number;
  roomName: string;
  scheduledEnd: string;
}

export function createSlotWarnProcessor(
  logger: Logger,
  prisma: PrismaClient,
  emitter: SocketEmitter,
): Processor<SlotWarnJobData> {
  return async (job) => {
    const { slotId, visitId, version, roomName, scheduledEnd } = job.data;
    logger.info({ slotId, version }, 'slot-warn: 10-min warning');

    // Version check: if the slot was extended or ended, the version won't match
    const slot = await prisma.interviewSlot.findUnique({
      where: { id: slotId },
      select: {
        version: true,
        status: true,
        visit: {
          select: {
            locationId: true,
            taOwnerId: true,
            candidate: { select: { name: true } },
          },
        },
      },
    });

    if (!slot) {
      logger.warn({ slotId }, 'slot-warn: slot not found, skipping');
      return;
    }
    if (slot.version !== version) {
      logger.info({ slotId, stored: slot.version, job: version }, 'slot-warn: stale version, skipping');
      return;
    }
    if (slot.status !== 'IN_INTERVIEW') {
      logger.info({ slotId, status: slot.status }, 'slot-warn: not IN_INTERVIEW, skipping');
      return;
    }

    const { locationId, taOwnerId, candidate } = slot.visit;
    const payload = { slotId, visitId, roomName, scheduledEnd, candidateName: candidate.name };

    // Emit real-time warning to security desk and TA owner
    await Promise.all([
      emitter.toSecurity(locationId, SOCKET_EVENTS.SLOT_WARNING, payload),
      emitter.toUser(taOwnerId, SOCKET_EVENTS.SLOT_WARNING, payload),
    ]);

    // Persist notification rows so they're visible after reconnect (US-09-07)
    const securityUsers = await prisma.user.findMany({
      where: { active: true, role: 'SECURITY', locationId },
      select: { id: true },
    });

    await prisma.notification.createMany({
      data: [
        ...securityUsers.map((u) => ({
          userId: u.id,
          type: NOTIFICATION_TYPES.SLOT_WARNING,
          title: '10-min warning',
          body: `${candidate.name} in ${roomName} — 10 minutes remaining`,
          metadata: { slotId, visitId, scheduledEnd },
        })),
        {
          userId: taOwnerId,
          type: NOTIFICATION_TYPES.SLOT_WARNING,
          title: '10-min warning',
          body: `${candidate.name} in ${roomName} — 10 minutes remaining`,
          metadata: { slotId, visitId, scheduledEnd },
        },
      ],
    });

    logger.info({ slotId, locationId }, 'slot-warn: warning emitted and notifications stored');
  };
}
