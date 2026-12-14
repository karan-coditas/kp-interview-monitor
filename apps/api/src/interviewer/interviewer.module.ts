import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@ivms/shared';
import { PrismaModule } from '../prisma/prisma.module';
import { VisitsModule } from '../visits/visits.module';
import { InterviewerController } from './interviewer.controller';
import { InterviewerService } from './interviewer.service';

@Module({
  imports: [
    PrismaModule,
    VisitsModule,
    BullModule.registerQueue({ name: QUEUE_NAMES.FEEDBACK_REMINDER }),
  ],
  controllers: [InterviewerController],
  providers: [InterviewerService],
})
export class InterviewerModule {}
