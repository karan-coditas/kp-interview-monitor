import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@ivms/shared';
import { GatewayModule } from '../gateway/gateway.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { VisitsModule } from '../visits/visits.module';
import { SlotsService } from './slots.service';
import { SlotsController } from './slots.controller';

@Module({
  imports: [
    PrismaModule,
    GatewayModule,
    NotificationsModule,
    VisitsModule,
    BullModule.registerQueue(
      { name: QUEUE_NAMES.SLOT_WARN },
      { name: QUEUE_NAMES.SLOT_EXPIRE },
      { name: QUEUE_NAMES.FEEDBACK_REMINDER },
    ),
  ],
  controllers: [SlotsController],
  providers: [SlotsService],
  exports: [SlotsService],
})
export class SlotsModule {}
