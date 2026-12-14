import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import type { User } from '@ivms/db';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { VisitsService } from './visits.service';

const roundSchema = z.object({
  roomId: z.string().min(1),
  interviewerId: z.string().min(1),
  scheduledStart: z.string().datetime(),
  scheduledEnd: z.string().datetime(),
});

const createVisitSchema = z.object({
  candidateId: z.string().min(1),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'visitDate must be YYYY-MM-DD'),
  position: z.string().min(1).optional(),
  locationId: z.string().min(1).optional(),
  rounds: z.array(roundSchema).min(1),
});

const updateVisitSchema = z.object({
  position: z.string().min(1).optional(),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  rounds: z.array(roundSchema).min(1).optional(),
});

const cancelSchema = z.object({
  reason: z.string().min(1),
});

@Controller('visits')
export class VisitsController {
  constructor(
    private visits: VisitsService,
    private prisma: PrismaService,
  ) {}

  // Interviewers list needed by TA when creating a visit
  @Get('/interviewers')
  @Roles('TA', 'ADMIN')
  listInterviewers() {
    return this.prisma.user.findMany({
      where: { role: 'INTERVIEWER', active: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
  }

  @Post()
  @Roles('TA')
  async create(@Body() body: unknown, @CurrentUser() user: User) {
    const parsed = createVisitSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const { visitDate, rounds, ...rest } = parsed.data;
    return this.visits.create(
      {
        ...rest,
        visitDate: new Date(visitDate + 'T00:00:00.000Z'),
        locationId: rest.locationId ?? user.locationId ?? '',
        rounds: rounds.map((r) => ({
          ...r,
          scheduledStart: new Date(r.scheduledStart),
          scheduledEnd: new Date(r.scheduledEnd),
        })),
      },
      { id: user.id, role: user.role!, locationId: user.locationId },
    );
  }

  // GET /visits/lookup?qr= must be BEFORE /:id to avoid route collision
  @Get('lookup')
  @Roles('SECURITY')
  async lookup(@Query('qr') qr: string) {
    if (!qr?.trim()) throw new UnprocessableEntityException('qr query param is required');
    return this.visits.findByToken(qr.trim());
  }

  @Get()
  @Roles('TA', 'ADMIN')
  async list(
    @CurrentUser() user: User,
    @Query('date') date?: string,
    @Query('status') status?: string,
    @Query('position') position?: string,
    @Query('owner') owner?: string,
  ) {
    return this.visits.list(
      { id: user.id, role: user.role!, locationId: user.locationId },
      { date, status, position, owner },
    );
  }

  @Get(':id')
  @Roles('TA', 'ADMIN', 'SECURITY')
  async findOne(@Param('id') id: string) {
    return this.visits.findById(id);
  }

  @Patch(':id')
  @Roles('TA', 'ADMIN')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: User) {
    const parsed = updateVisitSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const { visitDate, rounds, ...rest } = parsed.data;
    return this.visits.update(
      id,
      {
        ...rest,
        ...(visitDate ? { visitDate: new Date(visitDate + 'T00:00:00.000Z') } : {}),
        ...(rounds
          ? {
              rounds: rounds.map((r) => ({
                ...r,
                scheduledStart: new Date(r.scheduledStart),
                scheduledEnd: new Date(r.scheduledEnd),
              })),
            }
          : {}),
      },
      { id: user.id, role: user.role!, locationId: user.locationId },
    );
  }

  @Post(':id/cancel')
  @Roles('TA', 'ADMIN')
  async cancel(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: User) {
    const parsed = cancelSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.visits.cancel(id, parsed.data, { id: user.id, role: user.role! });
  }
}
