import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, SOCKET_EVENTS, NOTIFICATION_TYPES } from '@ivms/shared';
import type { Role } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../gateway/events.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VisitEventsService } from '../visits/visit-events.service';
import { VisitTransitionService } from '../visits/visit-transition.service';
import { VisitsService } from '../visits/visits.service';

export interface Actor {
  id: string;
  role: Role;
  locationId?: string | null;
}

export interface ExtendSlotDto {
  reason?: string;
}

export interface ReassignSlotDto {
  roomId: string;
}

@Injectable()
export class SlotsService {
  constructor(
    private prisma: PrismaService,
    private visitEvents: VisitEventsService,
    private transition: VisitTransitionService,
    private visitsService: VisitsService,
    private eventsGateway: EventsService,
    private notifications: NotificationsService,
    @InjectQueue(QUEUE_NAMES.SLOT_WARN) private warnQueue: Queue,
    @InjectQueue(QUEUE_NAMES.SLOT_EXPIRE) private expireQueue: Queue,
    @InjectQueue(QUEUE_NAMES.FEEDBACK_REMINDER) private feedbackReminderQueue: Queue,
  ) {}

  // ---------------------------------------------------------------------------
  // SLT-01 — Start slot: send candidate to cabin, schedule timers
  // ---------------------------------------------------------------------------

  async startSlot(slotId: string, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: {
        visit: {
          include: {
            location: { select: { warningMinutes: true } },
            taOwner: { select: { id: true } },
            candidate: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
      },
    });

    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);

    if (actor.locationId && slot.visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Slot belongs to a different location');
    }

    if (slot.status !== 'SCHEDULED') {
      throw new ConflictException(`Slot is already ${slot.status}; cannot start`);
    }

    if (slot.visit.status !== 'CHECKED_IN') {
      throw new ConflictException(
        `Visit must be CHECKED_IN to start a slot (currently ${slot.visit.status})`,
      );
    }

    const now = new Date();
    const version = slot.version; // version stays the same for a fresh start

    // Update slot status and actualStartAt
    await this.prisma.interviewSlot.update({
      where: { id: slotId },
      data: { status: 'IN_INTERVIEW', actualStartAt: now },
    });

    // Transition visit CHECKED_IN → IN_INTERVIEW
    await this.transition.transition({
      visitId: slot.visitId,
      to: 'IN_INTERVIEW',
      actor,
      event: 'slot.started',
      metadata: { slotId },
    });

    // Schedule warning job (10 min before scheduledEnd)
    const warningMinutes = slot.visit.location.warningMinutes ?? 10;
    const warnDelay = Math.max(
      0,
      slot.scheduledEnd.getTime() - warningMinutes * 60_000 - now.getTime(),
    );
    const expireDelay = Math.max(0, slot.scheduledEnd.getTime() - now.getTime());

    const warnJobId = `warn:${slotId}:v${version}`;
    const expireJobId = `expire:${slotId}:v${version}`;

    await this.warnQueue.add(
      'slot-warn',
      {
        slotId,
        visitId: slot.visitId,
        version,
        roomName: slot.room.name,
        scheduledEnd: slot.scheduledEnd.toISOString(),
      },
      { jobId: warnJobId, delay: warnDelay },
    );

    await this.expireQueue.add(
      'slot-expire',
      { slotId, visitId: slot.visitId, version },
      { jobId: expireJobId, delay: expireDelay },
    );

    // Real-time update: security board and TA owner
    this.eventsGateway.emitToSecurity(slot.visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, {
      slotId,
      visitId: slot.visitId,
    });
    this.eventsGateway.emitToUser(slot.visit.taOwner.id, SOCKET_EVENTS.VISIT_UPDATED, {
      slotId,
      visitId: slot.visitId,
      status: 'IN_INTERVIEW',
    });

    return { success: true, slotId, warnJobId, expireJobId };
  }

  // ---------------------------------------------------------------------------
  // SLT-05 / SLT-06 — Extend slot +15 min; reschedule timers; notify security
  // ---------------------------------------------------------------------------

  async extendSlot(slotId: string, dto: ExtendSlotDto, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: {
        visit: {
          include: {
            location: { select: { warningMinutes: true } },
            taOwner: { select: { id: true } },
            candidate: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
      },
    });

    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);

    if (actor.locationId && slot.visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Slot belongs to a different location');
    }

    if (slot.status !== 'IN_INTERVIEW' && slot.status !== 'OVERTIME') {
      throw new ConflictException(
        `Slot must be IN_INTERVIEW or OVERTIME to extend (currently ${slot.status})`,
      );
    }

    const newEnd = new Date(slot.scheduledEnd.getTime() + 15 * 60_000);

    // Cabin clash check for the extended window
    const avail = await this.visitsService.checkRoomAvailability({
      roomId: slot.roomId,
      start: slot.scheduledEnd, // only check the 15-min extension window
      end: newEnd,
      excludeSlotId: slotId,
    });
    if (!avail.available) {
      throw new ConflictException(
        `Room ${slot.room.name} is already booked during the extension window`,
      );
    }

    const oldVersion = slot.version;
    const newVersion = oldVersion + 1;

    // Cancel old timer jobs
    await Promise.allSettled([
      this.warnQueue.remove(`warn:${slotId}:v${oldVersion}`),
      this.expireQueue.remove(`expire:${slotId}:v${oldVersion}`),
    ]);

    // Persist extension
    await this.prisma.$transaction([
      this.prisma.interviewSlot.update({
        where: { id: slotId },
        data: { scheduledEnd: newEnd, version: newVersion, status: 'IN_INTERVIEW' },
      }),
      this.prisma.extension.create({
        data: {
          slotId,
          extendedById: actor.id,
          reason: dto.reason ?? null,
          newEndAt: newEnd,
        },
      }),
    ]);

    // If visit was OVERTIME, reset it back to IN_INTERVIEW
    if (slot.visit.status === 'OVERTIME') {
      await this.transition.transition({
        visitId: slot.visitId,
        to: 'IN_INTERVIEW',
        actor,
        event: 'slot.extended',
        metadata: { slotId, newEnd: newEnd.toISOString(), newVersion },
      });
    } else {
      // Append an event without visit status change
      await this.visitEvents.append({
        visitId: slot.visitId,
        event: 'slot.extended',
        actorId: actor.id,
        actorRole: actor.role,
        metadata: { slotId, newEnd: newEnd.toISOString(), newVersion },
      });
    }

    // Reschedule warn / expire with new version
    const warningMinutes = slot.visit.location.warningMinutes ?? 10;
    const now = Date.now();
    const newWarnDelay = Math.max(0, newEnd.getTime() - warningMinutes * 60_000 - now);
    const newExpireDelay = Math.max(0, newEnd.getTime() - now);

    await this.warnQueue.add(
      'slot-warn',
      {
        slotId,
        visitId: slot.visitId,
        version: newVersion,
        roomName: slot.room.name,
        scheduledEnd: newEnd.toISOString(),
      },
      { jobId: `warn:${slotId}:v${newVersion}`, delay: newWarnDelay },
    );

    await this.expireQueue.add(
      'slot-expire',
      { slotId, visitId: slot.visitId, version: newVersion },
      { jobId: `expire:${slotId}:v${newVersion}`, delay: newExpireDelay },
    );

    const locationId = slot.visit.locationId;
    const candidateName = slot.visit.candidate.name;
    const payload = {
      slotId,
      visitId: slot.visitId,
      roomName: slot.room.name,
      newEnd: newEnd.toISOString(),
      candidateName,
    };

    // SLT-06: notify Security with new end time
    this.eventsGateway.emitToSecurity(locationId, SOCKET_EVENTS.SLOT_EXTENDED, payload);
    this.eventsGateway.emitToUser(slot.visit.taOwner.id, SOCKET_EVENTS.SLOT_EXTENDED, payload);

    // Persist notifications
    const secUsers = await this.prisma.user.findMany({
      where: { active: true, role: 'SECURITY', locationId },
      select: { id: true },
    });

    await this.prisma.notification.createMany({
      data: [
        ...secUsers.map((u) => ({
          userId: u.id,
          type: NOTIFICATION_TYPES.SLOT_EXTENDED,
          title: 'Slot extended',
          body: `${candidateName} in ${slot.room.name} — extended to ${newEnd.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
          metadata: { slotId, visitId: slot.visitId, newEnd: newEnd.toISOString() },
        })),
        {
          userId: slot.visit.taOwner.id,
          type: NOTIFICATION_TYPES.SLOT_EXTENDED,
          title: 'Slot extended',
          body: `${candidateName} in ${slot.room.name} — extended to ${newEnd.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
          metadata: { slotId, visitId: slot.visitId, newEnd: newEnd.toISOString() },
        },
      ],
    });

    return { success: true, slotId, newEnd: newEnd.toISOString(), version: newVersion };
  }

  // ---------------------------------------------------------------------------
  // SLT-07 — End slot; free cabin; advance visit to next round or stay ready for checkout
  // ---------------------------------------------------------------------------

  async endSlot(slotId: string, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: {
        visit: {
          include: {
            slots: { orderBy: { slotNumber: 'asc' } },
            taOwner: { select: { id: true } },
            candidate: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
        interviewer: { select: { id: true, name: true, email: true } },
      },
    });

    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);

    if (actor.locationId && slot.visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Slot belongs to a different location');
    }

    if (slot.status !== 'IN_INTERVIEW' && slot.status !== 'OVERTIME') {
      throw new ConflictException(
        `Slot must be IN_INTERVIEW or OVERTIME to end (currently ${slot.status})`,
      );
    }

    const version = slot.version;

    // Cancel remaining timer jobs
    await Promise.allSettled([
      this.warnQueue.remove(`warn:${slotId}:v${version}`),
      this.expireQueue.remove(`expire:${slotId}:v${version}`),
    ]);

    // Mark slot completed
    await this.prisma.interviewSlot.update({
      where: { id: slotId },
      data: { status: 'COMPLETED', actualEndAt: new Date() },
    });

    // Determine if more rounds remain
    const nextSlot = slot.visit.slots.find(
      (s) => s.slotNumber > slot.slotNumber && s.status === 'SCHEDULED',
    );

    const visitFrom = slot.visit.status as 'IN_INTERVIEW' | 'OVERTIME';

    if (nextSlot) {
      // More rounds: return visit to CHECKED_IN so Security can send candidate to next cabin
      await this.transition.transition({
        visitId: slot.visitId,
        to: 'CHECKED_IN',
        actor,
        event: 'slot.ended',
        metadata: { slotId, nextSlotId: nextSlot.id },
      });
    } else {
      // Last round done — keep visit at IN_INTERVIEW; Security must explicitly checkout
      // This is already handled by transition map: IN_INTERVIEW → CHECKED_OUT via checkout
      // For now just log the event without a visit status change
      await this.visitEvents.append({
        visitId: slot.visitId,
        event: 'slot.ended',
        actorId: actor.id,
        actorRole: actor.role,
        statusBefore: visitFrom,
        metadata: { slotId, lastRound: true },
      });
    }

    // FBK-04 — Enqueue feedback reminder emails (4h + 24h) for the interviewer
    if (slot.interviewer) {
      const { id: interviewerId, name: interviewerName, email: interviewerEmail } = slot.interviewer;
      const candidateName = slot.visit.candidate.name;
      const fourHours = 4 * 60 * 60_000;
      const twentyFourHours = 24 * 60 * 60_000;
      await Promise.allSettled([
        this.feedbackReminderQueue.add(
          'feedback-reminder',
          { slotId, interviewerEmail, interviewerName, candidateName, reminderNumber: 1 },
          { jobId: `feedback-remind:${slotId}:${interviewerId}:1`, delay: fourHours },
        ),
        this.feedbackReminderQueue.add(
          'feedback-reminder',
          { slotId, interviewerEmail, interviewerName, candidateName, reminderNumber: 2 },
          { jobId: `feedback-remind:${slotId}:${interviewerId}:2`, delay: twentyFourHours },
        ),
      ]);
    }

    // Emit queue updated so Security board refreshes
    this.eventsGateway.emitToSecurity(slot.visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, {
      slotId,
      visitId: slot.visitId,
    });
    this.eventsGateway.emitToUser(slot.visit.taOwner.id, SOCKET_EVENTS.VISIT_UPDATED, {
      slotId,
      visitId: slot.visitId,
    });

    return { success: true, slotId, nextSlotId: nextSlot?.id ?? null };
  }

  // ---------------------------------------------------------------------------
  // QUE-03 — Reassign slot to a different cabin
  // ---------------------------------------------------------------------------

  async reassignSlot(slotId: string, dto: ReassignSlotDto, actor: Actor) {
    if (!dto.roomId?.trim()) {
      throw new BadRequestException('roomId is required');
    }

    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: {
        visit: {
          include: {
            taOwner: { select: { id: true } },
            candidate: { select: { name: true } },
          },
        },
        room: { select: { name: true } },
        interviewer: { select: { id: true } },
      },
    });

    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);

    if (slot.status !== 'SCHEDULED') {
      throw new ConflictException(`Only SCHEDULED slots can be reassigned (currently ${slot.status})`);
    }

    // Check new cabin availability for the slot's existing window
    const avail = await this.visitsService.checkRoomAvailability({
      roomId: dto.roomId,
      start: slot.scheduledStart,
      end: slot.scheduledEnd,
      excludeSlotId: slotId,
    });
    if (!avail.available) {
      throw new ConflictException(`Room ${dto.roomId} is already booked for that time window`);
    }

    await this.prisma.interviewSlot.update({
      where: { id: slotId },
      data: { roomId: dto.roomId },
    });

    await this.visitEvents.append({
      visitId: slot.visitId,
      event: 'slot.reassigned',
      actorId: actor.id,
      actorRole: actor.role,
      metadata: { slotId, oldRoomId: slot.roomId, newRoomId: dto.roomId },
    });

    const payload = { slotId, visitId: slot.visitId, newRoomId: dto.roomId };
    this.eventsGateway.emitToUser(slot.visit.taOwner.id, SOCKET_EVENTS.VISIT_UPDATED, payload);
    this.eventsGateway.emitToUser(slot.interviewer.id, SOCKET_EVENTS.VISIT_UPDATED, payload);

    return { success: true, slotId, roomId: dto.roomId };
  }
}
