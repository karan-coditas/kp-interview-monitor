import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface SlotExpireJobData {
  slotId: string;
  visitId: string;
  version: number;
}

export function createSlotExpireProcessor(logger: Logger): Processor<SlotExpireJobData> {
  return async (job) => {
    logger.info({ slotId: job.data.slotId, version: job.data.version }, 'slot-expire: transitioning to OVERTIME');
    // TODO SLT-03: set slot status=OVERTIME; emit socket slot.expired; check version
  };
}
