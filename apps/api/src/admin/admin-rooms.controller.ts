import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { Role } from '@ivms/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecentSignInGuard } from '../auth/guards/recent-signin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { writeAuditLog } from './audit.helper';

const createRoomSchema = z.object({
  name: z.string().min(1),
  capacity: z.number().int().min(1).default(1),
  locationId: z.string().min(1),
});

const updateRoomSchema = z.object({
  name: z.string().min(1).optional(),
  capacity: z.number().int().min(1).optional(),
  active: z.boolean().optional(),
});

interface Actor {
  id: string;
  role: Role;
}

@Controller('admin/rooms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminRoomsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  listRooms() {
    return this.prisma.room.findMany({
      include: { location: { select: { name: true } } },
      orderBy: [{ locationId: 'asc' }, { name: 'asc' }],
    });
  }

  @Post()
  async createRoom(@Body() body: unknown, @CurrentUser() actor: Actor) {
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const room = await this.prisma.room.create({ data: parsed.data });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'Room',
      entityId: room.id,
      action: 'CREATE',
      after: parsed.data,
    });
    return room;
  }

  @Get(':id/conflicts')
  async getRoomConflicts(@Param('id') id: string) {
    const now = new Date();
    return this.prisma.interviewSlot.findMany({
      where: {
        roomId: id,
        status: 'SCHEDULED',
        scheduledStart: { gte: now },
      },
      include: {
        visit: { select: { visitDate: true, candidate: { select: { name: true } } } },
      },
      orderBy: { scheduledStart: 'asc' },
    });
  }

  @Patch(':id')
  @UseGuards(RecentSignInGuard)
  async updateRoom(@Param('id') id: string, @Body() body: unknown, @CurrentUser() actor: Actor) {
    const parsed = updateRoomSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const before = await this.prisma.room.findUniqueOrThrow({ where: { id } });
    const updated = await this.prisma.room.update({ where: { id }, data: parsed.data });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'Room',
      entityId: id,
      action: parsed.data.active === false ? 'DEACTIVATE' : 'UPDATE',
      before: { name: before.name, capacity: before.capacity, active: before.active },
      after: { name: updated.name, capacity: updated.capacity, active: updated.active },
    });
    return updated;
  }

  @Delete(':id')
  @UseGuards(RecentSignInGuard)
  async deleteRoom(@Param('id') id: string, @CurrentUser() actor: Actor) {
    const before = await this.prisma.room.findUniqueOrThrow({ where: { id } });
    await this.prisma.room.delete({ where: { id } });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'Room',
      entityId: id,
      action: 'DELETE',
      before: { name: before.name },
    });
    return { success: true };
  }
}
