import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { VisitEventsService } from './visit-events.service';
import { VisitTransitionService } from './visit-transition.service';

@Module({
  imports: [PrismaModule],
  providers: [VisitEventsService, VisitTransitionService],
  exports: [VisitEventsService, VisitTransitionService],
})
export class VisitsModule {}
