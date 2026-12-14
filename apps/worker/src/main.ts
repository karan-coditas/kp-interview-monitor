import { createPrismaClient, pingDatabase } from '@ivms/db';
import { QUEUE_NAMES } from '@ivms/shared';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { loadEnv } from './env';
import { createHealthServer } from './health-server';
import { createLogger } from './logger';
import { createSystemProcessor } from './processors/system.processor';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env);
  const prisma = createPrismaClient();

  // BullMQ workers need maxRetriesPerRequest: null so blocking commands are never aborted.
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const workers = [new Worker(QUEUE_NAMES.SYSTEM, createSystemProcessor(logger), { connection })];
  for (const worker of workers) {
    worker.on('failed', (job, error) =>
      logger.error({ queue: worker.name, jobId: job?.id, err: error }, 'job failed'),
    );
  }

  const healthServer = createHealthServer({
    database: () => pingDatabase(prisma),
    redis: async () => (await connection.ping()) === 'PONG',
  });
  healthServer.listen(env.WORKER_HEALTH_PORT, () =>
    logger.info({ port: env.WORKER_HEALTH_PORT }, 'worker started'),
  );

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down');
    healthServer.close();
    await Promise.all(workers.map((worker) => worker.close()));
    await connection.quit();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error('Worker failed to start', error);
  process.exit(1);
});
