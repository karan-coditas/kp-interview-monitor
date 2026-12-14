import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@ivms/shared';
import { PrismaModule } from '../prisma/prisma.module';
import { VisitEventsService } from './visit-events.service';
import { VisitTransitionService } from './visit-transition.service';
import { VisitsService } from './visits.service';
import { VisitsController } from './visits.controller';
import { RoomsController } from './rooms.controller';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue(
      { name: QUEUE_NAMES.VISIT_INVITE_EMAIL },
      { name: QUEUE_NAMES.VISIT_NO_SHOW },
      { name: QUEUE_NAMES.VISIT_CANCEL_EMAIL },
    ),
  ],
  controllers: [VisitsController, RoomsController],
  providers: [VisitEventsService, VisitTransitionService, VisitsService],
  exports: [VisitEventsService, VisitTransitionService, VisitsService],
})
export class VisitsModule {}
