import {
  Controller,
  Get,
  Header,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminMetricsController {
  constructor(private prisma: PrismaService) {}

  // RPT-01 — Live metric counts for today
  @Get('metrics/live')
  async getLiveMetrics(@Query('locationId') locationId?: string) {
    const today = new Date();
    const dayStart = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);

    const where = {
      visitDate: { gte: dayStart, lt: dayEnd },
      ...(locationId ? { locationId } : {}),
    };

    const visits = await this.prisma.visit.groupBy({
      by: ['status'],
      where,
      _count: { status: true },
    });

    const counts: Record<string, number> = {};
    for (const v of visits) counts[v.status] = v._count.status;

    return {
      expected: (counts['SCHEDULED'] ?? 0) + (counts['ARRIVED'] ?? 0),
      inLobby: counts['CHECKED_IN'] ?? 0,
      inInterview: counts['IN_INTERVIEW'] ?? 0,
      overtime: counts['OVERTIME'] ?? 0,
      checkedOut: counts['CHECKED_OUT'] ?? 0,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
    };
  }

  // RPT-02 — Live overtime slots with minutes-over counter
  @Get('metrics/overtime')
  async getOvertimeSlots(@Query('locationId') locationId?: string) {
    const slots = await this.prisma.interviewSlot.findMany({
      where: {
        status: 'OVERTIME',
        ...(locationId ? { visit: { locationId } } : {}),
      },
      include: {
        visit: { select: { candidate: { select: { name: true } }, locationId: true } },
        room: { select: { name: true } },
      },
    });
    const now = Date.now();
    return slots.map((s) => ({
      slotId: s.id,
      candidateName: s.visit.candidate.name,
      roomName: s.room.name,
      scheduledEnd: s.scheduledEnd,
      minutesOver: Math.floor((now - s.scheduledEnd.getTime()) / 60_000),
    }));
  }

  // RPT-03 — Visit summary table (paginated)
  @Get('metrics')
  async getVisitSummary(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('locationId') locationId?: string,
    @Query('status') status?: string,
    @Query('taId') taId?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '50',
  ) {
    const skip = (Number(page) - 1) * Number(pageSize);
    const take = Math.min(Number(pageSize), 200);

    const where = {
      ...(from ? { visitDate: { gte: new Date(from) } } : {}),
      ...(to ? { visitDate: { lte: new Date(to) } } : {}),
      ...(locationId ? { locationId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(taId ? { taOwnerId: taId } : {}),
    };

    const [total, visits] = await Promise.all([
      this.prisma.visit.count({ where }),
      this.prisma.visit.findMany({
        where,
        include: {
          candidate: { select: { name: true, email: true } },
          taOwner: { select: { name: true } },
          location: { select: { name: true } },
          _count: { select: { slots: true } },
        },
        orderBy: { visitDate: 'desc' },
        skip,
        take,
      }),
    ]);

    return { total, page: Number(page), pageSize: take, visits };
  }

  // RPT-04 — Cabin utilisation trend
  @Get('metrics/cabin-utilisation')
  async getCabinUtilisation(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('locationId') locationId?: string,
  ) {
    const slots = await this.prisma.interviewSlot.findMany({
      where: {
        status: 'COMPLETED',
        actualStartAt: { not: null },
        actualEndAt: { not: null },
        ...(from ? { actualStartAt: { gte: new Date(from) } } : {}),
        ...(to ? { actualEndAt: { lte: new Date(to) } } : {}),
        ...(locationId ? { visit: { locationId } } : {}),
      },
      include: { room: { select: { name: true } } },
    });

    const byRoomDate = new Map<string, { roomId: string; roomName: string; date: string; usedMinutes: number }>();

    for (const s of slots) {
      if (!s.actualStartAt || !s.actualEndAt) continue;
      const date = s.actualStartAt.toISOString().split('T')[0] ?? '';
      const key = `${s.roomId}|${date}`;
      const existing = byRoomDate.get(key);
      const mins = (s.actualEndAt.getTime() - s.actualStartAt.getTime()) / 60_000;
      if (existing) {
        existing.usedMinutes += mins;
      } else {
        byRoomDate.set(key, {
          roomId: s.roomId,
          roomName: s.room.name,
          date,
          usedMinutes: mins,
        });
      }
    }

    return Array.from(byRoomDate.values()).sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
    );
  }

  // RPT-05 — CSV export: visits
  @Get('exports/visits.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="visits.csv"')
  async exportVisitsCsv(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('locationId') locationId?: string,
  ) {
    const visits = await this.prisma.visit.findMany({
      where: {
        ...(from ? { visitDate: { gte: new Date(from) } } : {}),
        ...(to ? { visitDate: { lte: new Date(to) } } : {}),
        ...(locationId ? { locationId } : {}),
      },
      include: {
        candidate: { select: { name: true, email: true } },
        taOwner: { select: { name: true } },
        location: { select: { name: true } },
      },
      orderBy: { visitDate: 'desc' },
    });

    const header = 'id,date,status,candidate,email,position,ta,location,checkIn,checkOut\n';
    const rows = visits
      .map((v) =>
        [
          v.id,
          v.visitDate.toISOString().split('T')[0],
          v.status,
          escapeCsv(v.candidate.name),
          escapeCsv(v.candidate.email),
          escapeCsv(v.position ?? ''),
          escapeCsv(v.taOwner.name ?? ''),
          escapeCsv(v.location.name),
          v.arrivedAt?.toISOString() ?? '',
          v.checkedOutAt?.toISOString() ?? '',
        ].join(','),
      )
      .join('\n');

    res.send(header + rows);
  }

  // RPT-05 — CSV export: audit log
  @Get('exports/audit.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="audit.csv"')
  async exportAuditCsv(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const entries = await this.prisma.adminAuditLog.findMany({
      where: {
        ...(from ? { occurredAt: { gte: new Date(from) } } : {}),
        ...(to ? { occurredAt: { lte: new Date(to) } } : {}),
      },
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { occurredAt: 'desc' },
    });

    const header = 'id,occurredAt,actor,entity,entityId,action\n';
    const rows = entries
      .map((e) =>
        [
          e.id,
          e.occurredAt.toISOString(),
          escapeCsv(`${e.actor.name ?? ''} <${e.actor.email}>`),
          e.entity,
          e.entityId,
          e.action,
        ].join(','),
      )
      .join('\n');

    res.send(header + rows);
  }

  // SM-04 — Visit event explorer
  @Get('events')
  async getVisitEvents(@Query('visitId') visitId?: string) {
    const where = visitId ? { visitId } : {};
    const events = await this.prisma.visitEvent.findMany({
      where,
      orderBy: { occurredAt: 'asc' },
      take: 500,
    });
    // Enrich actor info separately since VisitEvent has no actor relation
    const actorIds = [...new Set(events.map((e) => e.actorId).filter(Boolean))] as string[];
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const actorMap = Object.fromEntries(actors.map((a) => [a.id, a]));
    return events.map((e) => ({ ...e, actor: e.actorId ? (actorMap[e.actorId] ?? null) : null }));
  }
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
