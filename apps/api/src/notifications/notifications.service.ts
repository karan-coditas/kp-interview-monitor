import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@ivms/db';
import type { NotificationType } from '@ivms/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateNotificationDto {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateNotificationDto) {
    return this.prisma.notification.create({
      data: {
        userId: dto.userId,
        type: dto.type,
        title: dto.title,
        body: dto.body,
        metadata: (dto.metadata ?? null) as Prisma.InputJsonValue,
      },
    });
  }

  /** Create notifications for every user matching the given roles + location. */
  async createForRoles(opts: {
    locationId: string;
    roles: string[];
    type: NotificationType;
    title: string;
    body?: string;
    metadata?: Record<string, unknown>;
  }) {
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        role: { in: opts.roles as never[] },
        locationId: opts.locationId,
      },
      select: { id: true },
    });

    if (users.length === 0) return [];

    await this.prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        type: opts.type,
        title: opts.title,
        body: opts.body,
        metadata: (opts.metadata ?? null) as Prisma.InputJsonValue,
      })),
    });

    return users.map((u) => u.id);
  }

  /** List notifications for a user, newest first. */
  async list(userId: string, opts?: { unreadOnly?: boolean; limit?: number }) {
    return this.prisma.notification.findMany({
      where: {
        userId,
        ...(opts?.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: opts?.limit ?? 50,
    });
  }

  /** Count unread notifications. */
  async unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** Mark a single notification as read. */
  async markRead(id: string, requestingUserId: string) {
    const notif = await this.prisma.notification.findUnique({ where: { id } });
    if (!notif) throw new NotFoundException(`Notification ${id} not found`);
    if (notif.userId !== requestingUserId) throw new ForbiddenException();

    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  /** Mark all unread notifications for a user as read. */
  async markAllRead(userId: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { count };
  }
}
