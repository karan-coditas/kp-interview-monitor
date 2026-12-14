import { describe, expect, it } from 'vitest';
import { healthResponseSchema, readinessResponseSchema } from './health';

describe('health schemas', () => {
  it('accepts a valid liveness response', () => {
    const parsed = healthResponseSchema.parse({
      status: 'ok',
      service: 'api',
      uptimeSeconds: 12.5,
      timestamp: new Date().toISOString(),
    });
    expect(parsed.service).toBe('api');
  });

  it('rejects a readiness response with an unknown dependency state', () => {
    const result = readinessResponseSchema.safeParse({
      status: 'ready',
      checks: { database: 'degraded' },
      timestamp: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });
});
