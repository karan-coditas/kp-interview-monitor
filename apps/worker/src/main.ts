import { createPrismaClient, pingDatabase } from '@ivms/db';
import { QUEUE_NAMES } from '@ivms/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { loadEnv } from './env';
import { createHealthServer } from './health-server';
import { createLogger } from './logger';
import { createMailer } from './mailer/mailer';
import { createSocketEmitter } from './socket-emitter';
import { createDataRetentionProcessor } from './processors/data-retention.processor';
import { createEodSweepProcessor } from './processors/eod-sweep.processor';
import { createFeedbackReminderProcessor } from './processors/feedback-reminder.processor';
import { createSlotExpireProcessor } from './processors/slot-expire.processor';
import { createSlotSweeperProcessor } from './processors/slot-sweeper.processor';
import { createSlotWarnProcessor } from './processors/slot-warn.processor';
import { createSystemProcessor } from './processors/system.processor';
import { createVisitCancelEmailProcessor } from './processors/visit-cancel-email.processor';
import { createVisitInviteEmailProcessor } from './processors/visit-invite-email.processor';
import { createVisitNoShowProcessor } from './processors/visit-no-show.processor';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env);
  const prisma = createPrismaClient();
  const mailer = createMailer(env);

  // BullMQ workers need maxRetriesPerRequest: null so blocking commands are never aborted.
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

  // Separate publisher Redis client for socket event forwarding (must not be in subscribe mode).
  const pubRedis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const socketEmitter = createSocketEmitter(pubRedis);

  const workers = [
    new Worker(QUEUE_NAMES.SYSTEM, createSystemProcessor(logger), { connection }),
    new Worker(QUEUE_NAMES.VISIT_INVITE_EMAIL, createVisitInviteEmailProcessor(logger, mailer, env.MAIL_FROM), { connection }),
    new Worker(QUEUE_NAMES.VISIT_NO_SHOW, createVisitNoShowProcessor(logger, prisma), { connection }),
    new Worker(
      QUEUE_NAMES.VISIT_CANCEL_EMAIL,
      createVisitCancelEmailProcessor(logger, mailer, env.MAIL_FROM),
      { connection },
    ),
    new Worker(QUEUE_NAMES.SLOT_WARN, createSlotWarnProcessor(logger, prisma, socketEmitter), { connection }),
    new Worker(QUEUE_NAMES.SLOT_EXPIRE, createSlotExpireProcessor(logger, prisma, socketEmitter), { connection }),
    new Worker(QUEUE_NAMES.SLOT_SWEEPER, createSlotSweeperProcessor(logger, prisma, socketEmitter), { connection }),
    new Worker(QUEUE_NAMES.EOD_SWEEP, createEodSweepProcessor(logger, prisma, socketEmitter), { connection }),
    new Worker(
      QUEUE_NAMES.FEEDBACK_REMINDER,
      createFeedbackReminderProcessor(logger, mailer, env.MAIL_FROM),
      { connection },
    ),
    new Worker(QUEUE_NAMES.DATA_RETENTION, createDataRetentionProcessor(logger), { connection }),
  ];

  for (const worker of workers) {
    worker.on('failed', (job, error) =>
      logger.error({ queue: worker.name, jobId: job?.id, err: error }, 'job failed'),
    );
  }

  // Register repeatable jobs
  const sweeperQueue = new Queue(QUEUE_NAMES.SLOT_SWEEPER, { connection });
  await sweeperQueue.upsertJobScheduler(
    'slot-sweeper-60s',
    { every: 60_000 },
    { name: 'slot-sweeper', data: { runAt: new Date().toISOString() } },
  );

  const retentionQueue = new Queue(QUEUE_NAMES.DATA_RETENTION, { connection });
  await retentionQueue.upsertJobScheduler(
    'data-retention-monthly',
    { pattern: '0 2 1 * *' },
    { name: 'data-retention', data: { runAt: new Date().toISOString(), retentionYears: 3 } },
  );

  // CHK-03: Schedule per-location EOD sweeps based on each location's eodTime + timezone.
  // eodTime is stored as "HH:MM" in the location's local timezone.
  // We convert to a UTC cron pattern at schedule time (approximation; will drift at DST).
  const eodQueue = new Queue(QUEUE_NAMES.EOD_SWEEP, { connection });
  const locations = await prisma.location.findMany({
    select: { id: true, timezone: true, eodTime: true },
  });
  for (const loc of locations) {
    const [hStr, mStr] = loc.eodTime.split(':');
    const localHour = parseInt(hStr ?? '21', 10);
    const localMin = parseInt(mStr ?? '0', 10);
    // Compute approximate UTC offset for this timezone using a reference date
    const refDate = new Date();
    const utcOffsetMs =
      new Date(refDate.toLocaleString('en-US', { timeZone: 'UTC' })).getTime() -
      new Date(refDate.toLocaleString('en-US', { timeZone: loc.timezone })).getTime();
    const utcOffsetHours = Math.round(utcOffsetMs / 3_600_000);
    let utcHour = (localHour + utcOffsetHours + 24) % 24;
    const pattern = `${localMin} ${utcHour} * * *`;
    const today = new Date().toISOString().slice(0, 10);
    await eodQueue.upsertJobScheduler(
      `eod-${loc.id}`,
      { pattern },
      { name: 'eod-sweep', data: { locationId: loc.id, date: today } },
    );
    logger.info({ locationId: loc.id, pattern }, 'eod-sweep: scheduled');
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
    await Promise.all(workers.map((w) => w.close()));
    await sweeperQueue.close();
    await retentionQueue.close();
    await eodQueue.close();
    await connection.quit();
    pubRedis.disconnect();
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
