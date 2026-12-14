import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, SOCKET_EVENTS, NOTIFICATION_TYPES, socketRoom } from '@ivms/shared';
import type { Role } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../gateway/events.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VisitEventsService } from './visit-events.service';
import { VisitTransitionService, type TransitionActor } from './visit-transition.service';

// ---------------------------------------------------------------------------
// DTOs (validated upstream with Zod before entering the service)
// ---------------------------------------------------------------------------

export interface RoundDto {
  roomId: string;
  interviewerId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
}

export interface CreateVisitDto {
  candidateId: string;
  visitDate: Date;
  position?: string;
  locationId: string;
  rounds: RoundDto[];
}

export interface UpdateVisitDto {
  position?: string;
  visitDate?: Date;
  rounds?: RoundDto[];
}

export interface CancelVisitDto {
  reason: string;
}

export interface ArriveDto {
  gatePhotoKey: string;
  overrideReason?: string;
}

export interface VerifyDto {
  action: 'approve' | 'deny';
  matchResult: 'MATCH' | 'NO_MATCH';
  privacyConfirmed?: boolean;
  badgeHandedOver?: boolean;
  denyReason?: string;
}

export interface CheckoutDto {
  early?: boolean;
  reason?: string;
  badgeReturned?: boolean;
}

export interface AvailabilityQuery {
  roomId: string;
  start: Date;
  end: Date;
  excludeSlotId?: string;
}

export interface Actor {
  id: string;
  role: Role;
  locationId?: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class VisitsService {
  constructor(
    private prisma: PrismaService,
    private events: VisitEventsService,
    private transition: VisitTransitionService,
    private eventsGateway: EventsService,
    private notifications: NotificationsService,
    @InjectQueue(QUEUE_NAMES.VISIT_INVITE_EMAIL) private inviteQueue: Queue,
    @InjectQueue(QUEUE_NAMES.VISIT_NO_SHOW) private noShowQueue: Queue,
    @InjectQueue(QUEUE_NAMES.VISIT_CANCEL_EMAIL) private cancelEmailQueue: Queue,
  ) {}

  // -------------------------------------------------------------------------
  // VIS-02 — cabin availability
  // -------------------------------------------------------------------------

  async checkRoomAvailability(q: AvailabilityQuery) {
    const conflicts = await this.prisma.interviewSlot.findMany({
      where: {
        roomId: q.roomId,
        status: { notIn: ['CANCELLED'] },
        ...(q.excludeSlotId ? { NOT: { id: q.excludeSlotId } } : {}),
        AND: [
          { scheduledStart: { lt: q.end } },
          { scheduledEnd: { gt: q.start } },
        ],
      },
      select: {
        id: true,
        scheduledStart: true,
        scheduledEnd: true,
        visit: { select: { id: true, candidate: { select: { name: true } } } },
      },
    });
    return { available: conflicts.length === 0, conflicts };
  }

  // VIS-03 — interviewer overlap (non-blocking warning)
  private async checkInterviewerOverlap(
    interviewerId: string,
    start: Date,
    end: Date,
    excludeSlotId?: string,
  ) {
    return this.prisma.interviewSlot.findMany({
      where: {
        interviewerId,
        status: { notIn: ['CANCELLED'] },
        ...(excludeSlotId ? { NOT: { id: excludeSlotId } } : {}),
        AND: [{ scheduledStart: { lt: end } }, { scheduledEnd: { gt: start } }],
      },
      select: { id: true, scheduledStart: true, scheduledEnd: true },
    });
  }

  // -------------------------------------------------------------------------
  // VIS-01 — create visit
  // -------------------------------------------------------------------------

  async create(dto: CreateVisitDto, actor: Actor) {
    if (dto.rounds.length === 0) {
      throw new BadRequestException('At least one round is required');
    }

    // VIS-09: one non-cancelled visit per candidate per day
    const dateStart = new Date(isoDate(dto.visitDate) + 'T00:00:00.000Z');
    const dateEnd = new Date(isoDate(dto.visitDate) + 'T23:59:59.999Z');
    const existing = await this.prisma.visit.findFirst({
      where: {
        candidateId: dto.candidateId,
        visitDate: { gte: dateStart, lte: dateEnd },
        status: { notIn: ['CANCELLED'] },
      },
    });
    if (existing) {
      throw new ConflictException(
        `A visit already exists for this candidate on ${isoDate(dto.visitDate)} (id: ${existing.id})`,
      );
    }

    // VIS-02: cabin availability for all rounds
    const warnings: string[] = [];
    for (const round of dto.rounds) {
      if (round.scheduledEnd <= round.scheduledStart) {
        throw new BadRequestException('Round end must be after start');
      }
      const avail = await this.checkRoomAvailability({
        roomId: round.roomId,
        start: round.scheduledStart,
        end: round.scheduledEnd,
      });
      if (!avail.available) {
        throw new ConflictException(
          `Room ${round.roomId} is already booked during ${round.scheduledStart.toISOString()} – ${round.scheduledEnd.toISOString()}`,
        );
      }

      // VIS-03: interviewer overlap (non-blocking)
      const overlap = await this.checkInterviewerOverlap(
        round.interviewerId,
        round.scheduledStart,
        round.scheduledEnd,
      );
      if (overlap.length > 0) {
        warnings.push(`Interviewer ${round.interviewerId} has an overlapping slot`);
      }
    }

    // Sort rounds by start time and assign slotNumber
    const sortedRounds = [...dto.rounds].sort(
      (a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime(),
    );

    // Transaction: create visit + slots
    const visit = await this.prisma.visit.create({
      data: {
        candidateId: dto.candidateId,
        locationId: dto.locationId,
        taOwnerId: actor.id,
        visitDate: dto.visitDate,
        position: dto.position,
        slots: {
          create: sortedRounds.map((round, idx) => ({
            roomId: round.roomId,
            interviewerId: round.interviewerId,
            slotNumber: idx + 1,
            scheduledStart: round.scheduledStart,
            scheduledEnd: round.scheduledEnd,
          })),
        },
      },
      include: {
        candidate: { select: { id: true, name: true, email: true } },
        slots: {
          include: { room: { select: { id: true, name: true } } },
          orderBy: { slotNumber: 'asc' },
        },
      },
    });

    await this.events.append({
      visitId: visit.id,
      event: 'visit.created',
      actorId: actor.id,
      actorRole: actor.role,
      statusAfter: 'SCHEDULED',
    });

    // Emit socket event to security and admin so the queue board updates (US-09-02)
    this.eventsGateway.emitToSecurity(dto.locationId, SOCKET_EVENTS.VISIT_CREATED, { visitId: visit.id });
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_CREATED, { visitId: visit.id });

    // VIS-08: enqueue invite email
    await this.inviteQueue.add('send-invite', {
      visitId: visit.id,
      inviteToken: visit.inviteToken,
      candidateEmail: visit.candidate.email,
      candidateName: visit.candidate.name,
      visitDate: isoDate(dto.visitDate),
      position: dto.position,
      slots: visit.slots.map((s) => ({
        round: s.slotNumber,
        room: s.room.name,
        start: s.scheduledStart.toISOString(),
        end: s.scheduledEnd.toISOString(),
      })),
    });

    // VIS-07: no-show job fires graceMinutes after the first slot's start
    const location = await this.prisma.location.findUnique({
      where: { id: dto.locationId },
      select: { graceMinutes: true },
    });
    const graceMs = (location?.graceMinutes ?? 15) * 60 * 1000;
    const firstRound = sortedRounds[0];
    const firstStart = firstRound ? firstRound.scheduledStart : new Date();
    const delay = Math.max(0, firstStart.getTime() + graceMs - Date.now());
    await this.noShowQueue.add(
      'visit-no-show',
      { visitId: visit.id, graceMinutes: location?.graceMinutes ?? 15 },
      { jobId: `no-show:${visit.id}`, delay },
    );

    return { visit, warnings };
  }

  // -------------------------------------------------------------------------
  // VIS-06 — list visits
  // -------------------------------------------------------------------------

  async list(
    actor: Actor,
    filters: { date?: string; status?: string; position?: string; owner?: string },
  ) {
    const isTA = actor.role === 'TA';
    const where: Record<string, unknown> = {};

    // TA sees only their own unless admin
    if (isTA || filters.owner === 'me') {
      where.taOwnerId = actor.id;
    }

    if (filters.date) {
      const d = new Date(filters.date + 'T00:00:00.000Z');
      where.visitDate = { gte: d, lte: new Date(filters.date + 'T23:59:59.999Z') };
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.position) {
      where.position = { contains: filters.position, mode: 'insensitive' };
    }

    return this.prisma.visit.findMany({
      where,
      include: {
        candidate: { select: { id: true, name: true, email: true, phone: true } },
        slots: {
          select: {
            id: true,
            slotNumber: true,
            scheduledStart: true,
            scheduledEnd: true,
            status: true,
            room: { select: { id: true, name: true } },
          },
          orderBy: { slotNumber: 'asc' },
        },
        _count: { select: { slots: true } },
      },
      orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  // -------------------------------------------------------------------------
  // GET /visits/:id
  // -------------------------------------------------------------------------

  async findById(id: string) {
    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        candidate: true,
        slots: {
          include: {
            room: true,
            interviewer: { select: { id: true, name: true, email: true } },
            extensions: true,
          },
          orderBy: { slotNumber: 'asc' },
        },
        events: { orderBy: { occurredAt: 'asc' } },
      },
    });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);
    return visit;
  }

  // GET /visits/lookup?qr=  — SEC-03
  async findByToken(qr: string) {
    const visit = await this.prisma.visit.findUnique({
      where: { inviteToken: qr },
      include: {
        candidate: { select: { id: true, name: true, email: true, phone: true, photoKey: true } },
        slots: {
          include: { room: { select: { id: true, name: true } } },
          orderBy: { slotNumber: 'asc' },
        },
      },
    });
    if (!visit) throw new NotFoundException('No visit found for this QR token');
    return visit;
  }

  // -------------------------------------------------------------------------
  // VIS-04 — edit/reschedule
  // -------------------------------------------------------------------------

  async update(id: string, dto: UpdateVisitDto, actor: Actor) {
    const visit = await this.prisma.visit.findUnique({ where: { id } });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);
    if (visit.status !== 'SCHEDULED') {
      throw new ConflictException('Only SCHEDULED visits can be edited');
    }
    if (actor.role === 'TA' && visit.taOwnerId !== actor.id) {
      throw new ForbiddenException('You can only edit your own visits');
    }

    const updateData: Record<string, unknown> = {};
    if (dto.position !== undefined) updateData.position = dto.position;

    let resend = false;
    if (dto.visitDate) {
      updateData.visitDate = dto.visitDate;
      // Regenerate invite token on reschedule
      updateData.inviteToken = crypto.randomUUID();
      updateData.inviteSentAt = null;
      resend = true;
    }

    if (dto.rounds && dto.rounds.length > 0) {
      for (const round of dto.rounds) {
        if (round.scheduledEnd <= round.scheduledStart) {
          throw new BadRequestException('Round end must be after start');
        }
      }
      // Cancel existing scheduled slots and recreate
      await this.prisma.$transaction(async (tx) => {
        await tx.interviewSlot.updateMany({
          where: { visitId: id, status: 'SCHEDULED' },
          data: { status: 'CANCELLED' },
        });
        const sorted = [...dto.rounds!].sort(
          (a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime(),
        );
        for (const [idx, round] of sorted.entries()) {
          await tx.interviewSlot.create({
            data: {
              visitId: id,
              roomId: round.roomId,
              interviewerId: round.interviewerId,
              slotNumber: idx + 1,
              scheduledStart: round.scheduledStart,
              scheduledEnd: round.scheduledEnd,
            },
          });
        }
      });
    }

    const updated = await this.prisma.visit.update({
      where: { id },
      data: updateData,
      include: {
        candidate: { select: { id: true, name: true, email: true } },
        slots: {
          include: { room: { select: { id: true, name: true } } },
          orderBy: { slotNumber: 'asc' },
        },
      },
    });

    await this.events.append({
      visitId: id,
      event: 'visit.updated',
      actorId: actor.id,
      actorRole: actor.role,
      metadata: { fields: Object.keys(updateData) },
    });

    // Emit update to security board and admin
    this.eventsGateway.emitToSecurity(updated.locationId, SOCKET_EVENTS.VISIT_UPDATED, { visitId: id });
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id });

    if (resend) {
      // Re-enqueue invite email with new token
      await this.inviteQueue.add('send-invite', {
        visitId: updated.id,
        inviteToken: updated.inviteToken,
        candidateEmail: updated.candidate.email,
        candidateName: updated.candidate.name,
        visitDate: isoDate(updated.visitDate),
        position: updated.position ?? undefined,
        slots: updated.slots.map((s) => ({
          round: s.slotNumber,
          room: s.room.name,
          start: s.scheduledStart.toISOString(),
          end: s.scheduledEnd.toISOString(),
        })),
      });
      // Re-schedule no-show job
      await this.noShowQueue.remove(`no-show:${id}`);
      const loc = await this.prisma.location.findUnique({
        where: { id: updated.locationId },
        select: { graceMinutes: true },
      });
      const firstSlot = updated.slots[0];
      if (firstSlot) {
        const graceMs = (loc?.graceMinutes ?? 15) * 60 * 1000;
        const delay = Math.max(
          0,
          firstSlot.scheduledStart.getTime() + graceMs - Date.now(),
        );
        await this.noShowQueue.add(
          'visit-no-show',
          { visitId: id, graceMinutes: loc?.graceMinutes ?? 15 },
          { jobId: `no-show:${id}`, delay },
        );
      }
    }

    return updated;
  }

  // -------------------------------------------------------------------------
  // VIS-05 — cancel
  // -------------------------------------------------------------------------

  async cancel(id: string, dto: CancelVisitDto, actor: TransitionActor) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('A cancellation reason is required');
    }

    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        candidate: { select: { email: true, name: true } },
      },
    });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);

    await this.transition.transition({
      visitId: id,
      to: 'CANCELLED',
      actor,
      event: 'visit.cancelled',
      reason: dto.reason,
    });

    // Cancel pending no-show job
    await this.noShowQueue.remove(`no-show:${id}`);

    // Queue cancellation email
    await this.cancelEmailQueue.add('send-cancel', {
      visitId: id,
      candidateEmail: visit.candidate.email,
      candidateName: visit.candidate.name,
      visitDate: isoDate(visit.visitDate),
      cancelReason: dto.reason,
    });

    // Emit update to security board and admin
    this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'CANCELLED' });
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'CANCELLED' });

    return { success: true };
  }

  // -------------------------------------------------------------------------
  // GET /rooms + GET /rooms/availability
  // -------------------------------------------------------------------------

  async listRooms(locationId?: string) {
    return this.prisma.room.findMany({
      where: { active: true, ...(locationId ? { locationId } : {}) },
      orderBy: { name: 'asc' },
    });
  }

  // =========================================================================
  // SEC-04/05 — Arrive (Phase 7: Security Gate)
  // =========================================================================

  async arrive(id: string, dto: ArriveDto, actor: Actor) {
    if (!dto.gatePhotoKey?.trim()) {
      throw new BadRequestException('gatePhotoKey is required (upload the photo first)');
    }

    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        location: { select: { checkInWindowMins: true } },
        slots: { where: { status: 'SCHEDULED' }, orderBy: { slotNumber: 'asc' }, take: 1 },
        taOwner: { select: { id: true } },
      },
    });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);

    // Location scoping: security may only act on visits at their own location (US-06-10)
    if (actor.locationId && visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Visit belongs to a different location');
    }

    // SEC-04: check-in window enforcement
    const firstSlot = visit.slots[0];
    if (firstSlot) {
      const windowMs = (visit.location.checkInWindowMins ?? 30) * 60 * 1000;
      const earliestAllowed = firstSlot.scheduledStart.getTime() - windowMs;
      if (Date.now() < earliestAllowed && !dto.overrideReason?.trim()) {
        throw new BadRequestException(
          `Candidate arrived too early. Provide overrideReason to proceed.`,
        );
      }
    }

    // Transition SCHEDULED → ARRIVED
    await this.transition.transition({
      visitId: id,
      to: 'ARRIVED',
      actor,
      event: 'visit.arrived',
      metadata: {
        gatePhotoKey: dto.gatePhotoKey,
        ...(dto.overrideReason ? { overrideReason: dto.overrideReason } : {}),
      },
    });

    // Persist gate photo record and arrivedAt timestamp
    await this.prisma.$transaction([
      this.prisma.gatePhoto.create({
        data: { visitId: id, photoKey: dto.gatePhotoKey },
      }),
      this.prisma.visit.update({
        where: { id },
        data: {
          arrivedAt: new Date(),
          gatePhotoKey: dto.gatePhotoKey,
        },
      }),
    ]);

    // US-09-02 / US-06-09: notify TA owner in real time
    this.eventsGateway.emitToUser(visit.taOwner.id, SOCKET_EVENTS.VISIT_ARRIVED, {
      visitId: id,
      candidateName: (await this.prisma.visit.findUnique({
        where: { id },
        select: { candidate: { select: { name: true } } },
      }))?.candidate.name,
    });
    this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, { visitId: id });
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id });

    // Stored notification for TA owner (survives offline — US-09-07)
    await this.notifications.create({
      userId: visit.taOwner.id,
      type: NOTIFICATION_TYPES.VISIT_ARRIVED,
      title: 'Candidate arrived',
      body: `Candidate arrived at the gate for visit ${id}`,
      metadata: { visitId: id },
    });

    return { success: true };
  }

  // =========================================================================
  // SEC-06/07/08 — Verify (approve or deny entry) (Phase 7: Security Gate)
  // =========================================================================

  async verify(id: string, dto: VerifyDto, actor: Actor) {
    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        taOwner: { select: { id: true } },
        candidate: { select: { name: true } },
      },
    });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);

    // Location scoping
    if (actor.locationId && visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Visit belongs to a different location');
    }

    if (dto.action === 'approve') {
      if (!dto.privacyConfirmed) {
        throw new BadRequestException('privacyConfirmed is required to approve entry');
      }

      await this.transition.transition({
        visitId: id,
        to: 'CHECKED_IN',
        actor,
        event: 'visit.verified',
        metadata: {
          matchResult: dto.matchResult,
          privacyConfirmed: dto.privacyConfirmed,
          badgeHandedOver: dto.badgeHandedOver ?? false,
        },
      });

      await this.prisma.visit.update({
        where: { id },
        data: {
          checkedInAt: new Date(),
          verificationMatch: dto.matchResult as 'MATCH' | 'NO_MATCH',
          ...(dto.badgeHandedOver ? { badgeHandedAt: new Date() } : {}),
        },
      });

      this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, { visitId: id });
      this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id });
    } else {
      // deny
      if (!dto.denyReason?.trim()) {
        throw new BadRequestException('denyReason is required to deny entry');
      }

      await this.transition.transition({
        visitId: id,
        to: 'DENIED',
        actor,
        event: 'visit.denied',
        metadata: {
          matchResult: dto.matchResult,
          denyReason: dto.denyReason,
        },
        reason: dto.denyReason,
      });

      // US-06-09: notify TA owner of denial in real time
      const eventPayload = { visitId: id, denyReason: dto.denyReason };
      this.eventsGateway.emitToUser(visit.taOwner.id, SOCKET_EVENTS.VISIT_UPDATED, {
        ...eventPayload,
        status: 'DENIED',
      });
      this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'DENIED' });
      this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, { visitId: id });

      // Stored notification for TA owner
      await this.notifications.create({
        userId: visit.taOwner.id,
        type: NOTIFICATION_TYPES.VISIT_DENIED,
        title: 'Entry denied',
        body: `Entry denied for ${visit.candidate.name}: ${dto.denyReason}`,
        metadata: { visitId: id, denyReason: dto.denyReason },
      });
    }

    return { success: true, action: dto.action };
  }

  // =========================================================================
  // CHK-01 / CHK-02 — Checkout (normal and early)
  // =========================================================================

  async checkout(id: string, dto: CheckoutDto, actor: Actor) {
    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        slots: { where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } } },
        taOwner: { select: { id: true } },
      },
    });
    if (!visit) throw new NotFoundException(`Visit ${id} not found`);

    if (actor.locationId && visit.locationId !== actor.locationId) {
      throw new ForbiddenException('Visit belongs to a different location');
    }

    const allowedFrom: string[] = ['CHECKED_IN', 'IN_INTERVIEW', 'OVERTIME'];
    if (!allowedFrom.includes(visit.status)) {
      throw new ConflictException(
        `Cannot checkout a visit with status ${visit.status}`,
      );
    }

    if (!dto.early) {
      // Normal checkout: no active IN_INTERVIEW slot allowed
      const activeSlot = visit.slots.find((s) => s.status === 'IN_INTERVIEW');
      if (activeSlot) {
        throw new ConflictException(
          'An interview is still in progress. End the slot before checking out, or use early checkout.',
        );
      }
    }

    if (dto.early) {
      if (!dto.reason?.trim()) {
        throw new BadRequestException('reason is required for early checkout');
      }
      // Cancel all remaining active slots (workers will skip stale jobs via status check)
      await this.prisma.interviewSlot.updateMany({
        where: { visitId: id, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        data: { status: 'CANCELLED' },
      });
    }

    await this.transition.transition({
      visitId: id,
      to: 'CHECKED_OUT',
      actor,
      event: 'visit.checked_out',
      metadata: {
        early: dto.early ?? false,
        ...(dto.reason ? { reason: dto.reason } : {}),
      },
    });

    await this.prisma.visit.update({
      where: { id },
      data: {
        checkedOutAt: new Date(),
        ...(dto.early ? { checkoutEarly: true, checkoutReason: dto.reason } : {}),
        ...(dto.badgeReturned ? { badgeReturnedAt: new Date() } : {}),
      },
    });

    this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.QUEUE_UPDATED, { visitId: id });
    this.eventsGateway.emitToSecurity(visit.locationId, SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'CHECKED_OUT' });
    this.eventsGateway.emitToUser(visit.taOwner.id, SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'CHECKED_OUT' });
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.VISIT_UPDATED, { visitId: id, status: 'CHECKED_OUT' });

    return { success: true };
  }
}
