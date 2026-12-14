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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecentSignInGuard } from '../auth/guards/recent-signin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { writeAuditLog } from './audit.helper';

const ianaTimezones = Intl.supportedValuesOf('timeZone');

const locationSettingsSchema = z.object({
  timezone: z
    .string()
    .refine((tz) => ianaTimezones.includes(tz), { message: 'Invalid IANA timezone' })
    .optional(),
  checkInWindowMins: z.number().int().min(0).max(240).optional(),
  graceMinutes: z.number().int().min(0).max(60).optional(),
  warningMinutes: z.number().int().min(0).max(60).optional(),
  defaultSlotMins: z.number().int().min(15).max(480).optional(),
  eodTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

interface Actor {
  id: string;
  role: Role;
}

@Controller('admin/locations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminLocationsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  listLocations() {
    return this.prisma.location.findMany({ orderBy: { name: 'asc' } });
  }

  @Patch(':id/settings')
  @UseGuards(RecentSignInGuard)
  async updateSettings(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: Actor,
  ) {
    const parsed = locationSettingsSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const before = await this.prisma.location.findUniqueOrThrow({ where: { id } });
    const updated = await this.prisma.location.update({ where: { id }, data: parsed.data });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'Location',
      entityId: id,
      action: 'UPDATE',
      before: {
        timezone: before.timezone,
        checkInWindowMins: before.checkInWindowMins,
        graceMinutes: before.graceMinutes,
        warningMinutes: before.warningMinutes,
        defaultSlotMins: before.defaultSlotMins,
        eodTime: before.eodTime,
      },
      after: parsed.data,
    });
    return updated;
  }
}
