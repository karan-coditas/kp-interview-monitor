import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_HD: z.string().default('coditas.com'),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().default(86400),
  S3_ENDPOINT: z.string().default('http://localhost:9002'),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('ivms-photos'),
  S3_ACCESS_KEY: z.string().default('minioadmin'),
  S3_SECRET_KEY: z.string().default('minioadmin'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  MAIL_FROM: z.string().default('IVMS <no-reply@ivms.local>'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Loads the repo-root `.env` for local runs (containers get real environment
 * variables instead) and validates it. Fails fast on missing configuration.
 */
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

export const ENV = Symbol('ENV');
