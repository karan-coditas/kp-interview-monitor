import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@ivms/shared';
import type { Role } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { VisitEventsService } from '../visits/visit-events.service';

export interface Actor {
  id: string;
  role: Role;
}

export interface SubmitFeedbackDto {
  recommendation: 'STRONG_YES' | 'YES' | 'MAYBE' | 'NO' | 'STRONG_NO';
  rating?: number;
  criteria: Record<string, { score: number; comment?: string }>;
  notes?: string;
  templateId?: string;
}

@Injectable()
export class InterviewerService {
  constructor(
    private prisma: PrismaService,
    private visitEvents: VisitEventsService,
    @InjectQueue(QUEUE_NAMES.FEEDBACK_REMINDER) private reminderQueue: Queue,
  ) {}

  // FBK-01 — my interviews for a given date
  async getMySlots(actorId: string, date?: string) {
    const targetDate = date ? new Date(date) : new Date();
    const dayStart = new Date(
      Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()),
    );
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);

    const slots = await this.prisma.interviewSlot.findMany({
      where: {
        interviewerId: actorId,
        scheduledStart: { gte: dayStart, lt: dayEnd },
      },
      include: {
        visit: {
          select: { position: true, locationId: true, taOwnerId: true },
        },
        room: { select: { name: true } },
        feedbacks: {
          where: { interviewerId: actorId },
          select: { id: true },
        },
      },
      orderBy: { scheduledStart: 'asc' },
    });

    return slots.map((s) => ({
      id: s.id,
      slotNumber: s.slotNumber,
      status: s.status,
      scheduledStart: s.scheduledStart,
      scheduledEnd: s.scheduledEnd,
      actualStartAt: s.actualStartAt,
      actualEndAt: s.actualEndAt,
      roomName: s.room.name,
      jobPosition: s.visit.position,
      hasFeedback: s.feedbacks.length > 0,
      visitId: s.visitId,
    }));
  }

  // FBK-02 — submit feedback for a slot
  async submitFeedback(slotId: string, dto: SubmitFeedbackDto, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: {
        visit: { select: { id: true } },
        interviewer: { select: { id: true, name: true, email: true } },
      },
    });

    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);
    if (slot.interviewerId !== actor.id) {
      throw new ForbiddenException('You are not the interviewer for this slot');
    }

    // Fetch active template if templateId not supplied
    let templateId = dto.templateId ?? null;
    if (!templateId) {
      const tmpl = await this.prisma.feedbackTemplate.findFirst({
        where: { isDefault: true, isActive: true },
        select: { id: true },
      });
      templateId = tmpl?.id ?? null;
    }

    const existing = await this.prisma.feedback.findUnique({
      where: { slotId_interviewerId: { slotId, interviewerId: actor.id } },
    });
    if (existing) throw new ConflictException('Feedback already submitted for this slot');

    const feedback = await this.prisma.feedback.create({
      data: {
        slotId,
        interviewerId: actor.id,
        templateId,
        recommendation: dto.recommendation,
        rating: dto.rating ?? null,
        criteria: dto.criteria as object,
        notes: dto.notes ?? null,
      },
    });

    // Cancel any existing reminder jobs (idempotent — may not exist yet)
    await Promise.allSettled([
      this.reminderQueue.remove(`feedback-remind:${slotId}:${actor.id}:1`),
      this.reminderQueue.remove(`feedback-remind:${slotId}:${actor.id}:2`),
    ]);

    return feedback;
  }

  // FBK-03 — edit feedback within 24 h
  async updateFeedback(slotId: string, dto: Partial<SubmitFeedbackDto>, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: { visit: { select: { id: true } } },
    });
    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);
    if (slot.interviewerId !== actor.id) {
      throw new ForbiddenException('You are not the interviewer for this slot');
    }

    const existing = await this.prisma.feedback.findUnique({
      where: { slotId_interviewerId: { slotId, interviewerId: actor.id } },
    });
    if (!existing) throw new NotFoundException('No feedback found for this slot');

    const lockAt = new Date(existing.submittedAt.getTime() + 24 * 60 * 60_000);
    if (new Date() > lockAt) {
      throw new ForbiddenException('Feedback is locked after 24 hours');
    }

    const updated = await this.prisma.feedback.update({
      where: { slotId_interviewerId: { slotId, interviewerId: actor.id } },
      data: {
        ...(dto.recommendation ? { recommendation: dto.recommendation } : {}),
        ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
        ...(dto.criteria ? { criteria: dto.criteria as object } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });

    await this.visitEvents.append({
      visitId: slot.visit.id,
      event: 'feedback.updated',
      actorId: actor.id,
      actorRole: actor.role,
      metadata: { slotId, feedbackId: existing.id },
    });

    return updated;
  }

  // FBK-05 — get feedback for a slot (role-scoped)
  async getFeedback(slotId: string, actor: Actor) {
    const slot = await this.prisma.interviewSlot.findUnique({
      where: { id: slotId },
      include: { visit: { select: { taOwnerId: true } } },
    });
    if (!slot) throw new NotFoundException(`Slot ${slotId} not found`);

    if (actor.role === 'TA' && slot.visit.taOwnerId !== actor.id) {
      throw new ForbiddenException('You can only view feedback for your own visits');
    }
    if (actor.role === 'SECURITY') {
      throw new ForbiddenException('Security role cannot view feedback');
    }
    if (actor.role === 'INTERVIEWER') {
      // Interviewers can only see their own feedback row
      return this.prisma.feedback.findMany({
        where: { slotId, interviewerId: actor.id },
        include: { interviewer: { select: { name: true, email: true } } },
      });
    }

    return this.prisma.feedback.findMany({
      where: { slotId },
      include: { interviewer: { select: { name: true, email: true } } },
    });
  }
}
