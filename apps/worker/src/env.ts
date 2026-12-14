import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_SECURE: z.coerce.boolean().default(false),
  MAIL_FROM: z.string().default('IVMS <no-reply@ivms.local>'),
});

export type Env = z.infer<typeof envSchema>;

/** Loads the repo-root `.env` for local runs and validates the configuration. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const dotenvPath = resolve(process.cwd(), '../../.env');
  if (source === process.env && existsSync(dotenvPath)) {
    process.loadEnvFile(dotenvPath);
  }

  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
