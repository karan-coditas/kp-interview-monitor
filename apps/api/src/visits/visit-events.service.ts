import { Injectable } from '@nestjs/common';
import type { Role, VisitStatus } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface AppendEventOptions {
  visitId: string;
  event: string;
  actorId?: string;
  actorRole?: Role;
  statusBefore?: VisitStatus;
  statusAfter?: VisitStatus;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class VisitEventsService {
  constructor(private prisma: PrismaService) {}

  append(opts: AppendEventOptions) {
    return this.prisma.visitEvent.create({
      data: {
        visitId: opts.visitId,
        event: opts.event,
        actorId: opts.actorId ?? null,
        actorRole: opts.actorRole ?? null,
        statusBefore: opts.statusBefore ?? null,
        statusAfter: opts.statusAfter ?? null,
        metadata: (opts.metadata as object) ?? undefined,
      },
    });
  }
}
