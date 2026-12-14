import type { Processor } from 'bullmq';
import type { Logger } from 'pino';

export interface DataRetentionJobData {
  runAt: string;
  retentionYears: number;
}

export function createDataRetentionProcessor(logger: Logger): Processor<DataRetentionJobData> {
  return async (job) => {
    logger.info(
      { runAt: job.data.runAt, retentionYears: job.data.retentionYears },
      'data-retention: anonymising old candidate data',
    );
    // TODO ADM-06: anonymise candidates older than retentionYears; delete photos from S3
  };
}
