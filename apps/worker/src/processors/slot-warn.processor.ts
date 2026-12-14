import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface SlotWarnJobData {
  slotId: string;
  visitId: string;
  version: number;
  roomName: string;
  scheduledEnd: string;
}

export function createSlotWarnProcessor(logger: Logger): Processor<SlotWarnJobData> {
  return async (job) => {
    logger.info({ slotId: job.data.slotId, version: job.data.version }, 'slot-warn: 10-min warning');
    // TODO SLT-02: emit socket slot.warning; check job.data.version matches DB slot version
  };
}
