import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface EodSweepJobData {
  locationId: string;
  date: string;
}

export function createEodSweepProcessor(logger: Logger): Processor<EodSweepJobData> {
  return async (job) => {
    logger.info({ locationId: job.data.locationId, date: job.data.date }, 'eod-sweep: flagging open visits');
    // TODO CHK-03: find visits still open at EOD; emit notification to Security + Admin
  };
}
