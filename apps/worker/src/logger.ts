import pino from 'pino';
import type { Env } from './env';

export function createLogger(env: Env): pino.Logger {
  return pino({
    name: 'worker',
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === 'development'
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
  });
}
