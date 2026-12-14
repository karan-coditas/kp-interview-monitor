import type { Job } from 'bullmq';
import type pino from 'pino';

export type SystemJobName = 'ping';

/**
 * Placeholder processor proving the API → Redis → worker path end to end.
 * Real queues (slot timers, sweeper, emails, retention) arrive with their stories.
 */
export function createSystemProcessor(logger: pino.Logger) {
  return async (job: Job<unknown, unknown, string>): Promise<{ ok: true }> => {
    switch (job.name as SystemJobName) {
      case 'ping':
        logger.info({ jobId: job.id }, 'system ping processed');
        return { ok: true };
      default:
        throw new Error(`Unknown system job: ${job.name}`);
    }
  };
}
