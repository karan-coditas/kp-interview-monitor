import {
  Body,
  Controller,
  Param,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import type { User } from '@ivms/db';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SlotsService } from './slots.service';

const extendSlotSchema = z.object({
  reason: z.string().min(1).optional(),
});

const reassignSlotSchema = z.object({
  roomId: z.string().min(1),
});

@Controller('slots')
export class SlotsController {
  constructor(private slots: SlotsService) {}

  // SLT-01 — Security sends candidate to cabin; starts timers
  @Post(':id/start')
  @Roles('SECURITY')
  async start(@Param('id') id: string, @CurrentUser() user: User) {
    return this.slots.startSlot(id, {
      id: user.id,
      role: user.role!,
      locationId: user.locationId,
    });
  }

  // SLT-05 — TA extends slot +15 min; optional reason
  @Post(':id/extend')
  @Roles('TA', 'ADMIN')
  async extend(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: User,
  ) {
    const parsed = extendSlotSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.slots.extendSlot(id, parsed.data, {
      id: user.id,
      role: user.role!,
      locationId: user.locationId,
    });
  }

  // SLT-07 — Security ends slot; frees cabin; advances visit
  @Post(':id/end')
  @Roles('SECURITY')
  async end(@Param('id') id: string, @CurrentUser() user: User) {
    return this.slots.endSlot(id, {
      id: user.id,
      role: user.role!,
      locationId: user.locationId,
    });
  }

  // QUE-03 — TA reassigns slot to a different free cabin
  @Post(':id/reassign')
  @Roles('TA', 'ADMIN')
  async reassign(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: User,
  ) {
    const parsed = reassignSlotSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.slots.reassignSlot(id, parsed.data, {
      id: user.id,
      role: user.role!,
      locationId: user.locationId,
    });
  }
}
