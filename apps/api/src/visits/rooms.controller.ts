import { Controller, Get, Query, UnprocessableEntityException } from '@nestjs/common';
import type { User } from '@ivms/db';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { VisitsService } from './visits.service';

@Controller('rooms')
export class RoomsController {
  constructor(
    private visits: VisitsService,
    private prisma: PrismaService,
  ) {}

  @Get()
  @Roles('TA', 'ADMIN', 'SECURITY')
  listRooms(@CurrentUser() user: User) {
    return this.visits.listRooms(user.locationId ?? undefined);
  }

  @Get('availability')
  @Roles('TA', 'ADMIN')
  async checkAvailability(
    @Query('roomId') roomId: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('excludeSlotId') excludeSlotId?: string,
  ) {
    if (!roomId || !start || !end) {
      throw new UnprocessableEntityException('roomId, start and end are required');
    }
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      throw new UnprocessableEntityException('start and end must be valid ISO datetimes');
    }
    if (endDate <= startDate) {
      throw new UnprocessableEntityException('end must be after start');
    }
    return this.visits.checkRoomAvailability({
      roomId,
      start: startDate,
      end: endDate,
      excludeSlotId,
    });
  }
}
