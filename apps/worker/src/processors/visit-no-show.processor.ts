import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface NoShowJobData {
  visitId: string;
  graceMinutes: number;
}

export function createVisitNoShowProcessor(logger: Logger): Processor<NoShowJobData> {
  return async (job) => {
    logger.info({ visitId: job.data.visitId }, 'visit-no-show: processing');
    // TODO SM-01: transition visit to NO_SHOW if still SCHEDULED
  };
}
