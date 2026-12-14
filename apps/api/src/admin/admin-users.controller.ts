import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { Role } from '@ivms/shared';
import { roleSchema } from '@ivms/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

const updateUserSchema = z.object({
  role: roleSchema.nullable().optional(),
  locationId: z.string().nullable().optional(),
  active: z.boolean().optional(),
});

type UpdateUserDto = z.infer<typeof updateUserSchema>;

interface Actor {
  id: string;
  role: Role;
}

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminUsersController {
  constructor(private prisma: PrismaService) {}

  @Get()
  listUsers() {
    return this.prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, locationId: true, active: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Patch(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: Actor,
  ) {
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const dto: UpdateUserDto = parsed.data;

    const before = await this.prisma.user.findUniqueOrThrow({ where: { id } });

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.locationId !== undefined ? { locationId: dto.locationId } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      select: { id: true, email: true, name: true, role: true, locationId: true, active: true },
    });

    await this.prisma.adminAuditLog.create({
      data: {
        actorId: actor.id,
        entity: 'User',
        entityId: id,
        action: 'UPDATE',
        before: { role: before.role, locationId: before.locationId, active: before.active },
        after: { role: updated.role, locationId: updated.locationId, active: updated.active },
      },
    });

    return updated;
  }
}
