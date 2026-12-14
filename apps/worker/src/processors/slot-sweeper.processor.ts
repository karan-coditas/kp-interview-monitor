import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface SlotSweeperJobData {
  runAt: string;
}

export function createSlotSweeperProcessor(logger: Logger): Processor<SlotSweeperJobData> {
  return async (job) => {
    logger.info({ runAt: job.data.runAt }, 'slot-sweeper: checking for missed expiries');
    // TODO SLT-04: query interview_slots WHERE status=IN_INTERVIEW AND scheduledEnd < now(); transition each to OVERTIME
  };
}
