import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import type { User } from '@ivms/db';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** GET /api/v1/notifications?unread=true — list my notifications (US-09-06). */
  @Get()
  async list(
    @CurrentUser() user: User,
    @Query('unread') unread?: string,
  ) {
    const items = await this.notifications.list(user.id, { unreadOnly: unread === 'true' });
    const unreadCount = await this.notifications.unreadCount(user.id);
    return { items, unreadCount };
  }

  /** PATCH /api/v1/notifications/:id/read — mark one as read (US-09-06). */
  @Patch(':id/read')
  async markRead(@Param('id') id: string, @CurrentUser() user: User) {
    return this.notifications.markRead(id, user.id);
  }

  /** PATCH /api/v1/notifications/read-all — mark all as read. */
  @Patch('read-all')
  async markAllRead(@CurrentUser() user: User) {
    return this.notifications.markAllRead(user.id);
  }
}
