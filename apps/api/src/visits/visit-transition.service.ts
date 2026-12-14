import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Role, VisitStatus } from '@ivms/shared';
import { SOCKET_EVENTS } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../gateway/events.service';
import { VisitEventsService } from './visit-events.service';

/** All legal (from → to) status transitions for a Visit. */
const VALID_TRANSITIONS: Readonly<[VisitStatus, VisitStatus][]> = [
  ['SCHEDULED', 'ARRIVED'],       // SEC-04 arrive
  ['SCHEDULED', 'CANCELLED'],     // VIS-05 cancel
  ['SCHEDULED', 'NO_SHOW'],       // VIS-07 no-show job
  ['ARRIVED', 'CHECKED_IN'],      // SEC-07 approve entry
  ['ARRIVED', 'DENIED'],          // SEC-08 deny entry
  ['CHECKED_IN', 'IN_INTERVIEW'], // SLT-01 start first slot
  ['IN_INTERVIEW', 'CHECKED_IN'], // SLT-07 slot ended, more rounds remain
  ['IN_INTERVIEW', 'OVERTIME'],   // SLT-03 slot expired
  ['IN_INTERVIEW', 'CHECKED_OUT'],// CHK-01 checkout after last round
  ['OVERTIME', 'IN_INTERVIEW'],   // SLT-05 extend resets back
  ['OVERTIME', 'CHECKED_IN'],     // SLT-07 overtime slot ended, more rounds
  ['OVERTIME', 'CHECKED_OUT'],    // CHK-02 early checkout while overtime
  ['CHECKED_IN', 'CHECKED_OUT'],  // CHK-02 early checkout
];

const TRANSITION_SET = new Set(
  VALID_TRANSITIONS.map(([from, to]) => `${from}→${to}`),
);

export interface TransitionActor {
  id: string;
  role: Role;
}

export interface TransitionOptions {
  visitId: string;
  to: VisitStatus;
  actor: TransitionActor;
  event: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class VisitTransitionService {
  constructor(
    private prisma: PrismaService,
    private events: VisitEventsService,
    private eventsGateway: EventsService,
  ) {}

  async transition(opts: TransitionOptions) {
    const visit = await this.prisma.visit.findUnique({ where: { id: opts.visitId } });
    if (!visit) throw new NotFoundException(`Visit ${opts.visitId} not found`);

    const from = visit.status as VisitStatus;
    const key = `${from}→${opts.to}`;
    if (!TRANSITION_SET.has(key)) {
      throw new ConflictException(
        `Invalid transition: ${from} → ${opts.to} is not permitted`,
      );
    }

    const updated = await this.prisma.visit.update({
      where: { id: opts.visitId },
      data: { status: opts.to },
    });

    await this.events.append({
      visitId: opts.visitId,
      event: opts.event,
      actorId: opts.actor.id,
      actorRole: opts.actor.role,
      statusBefore: from,
      statusAfter: opts.to,
      metadata: opts.reason ? { reason: opts.reason, ...opts.metadata } : opts.metadata,
    });

    // RPT-01 — notify Admin dashboard of status change so metric tiles update
    this.eventsGateway.emitToAdmin(SOCKET_EVENTS.METRICS_TICK, {
      visitId: opts.visitId,
      locationId: updated.locationId,
      from,
      to: opts.to,
    });

    return updated;
  }
}
