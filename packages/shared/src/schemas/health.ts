import { z } from 'zod';

export const dependencyStatusSchema = z.enum(['up', 'down']);

/** Response of `GET /health` (liveness). */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
});

/** Response of `GET /ready` (readiness): 200 when every check is up, otherwise 503. */
export const readinessResponseSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  checks: z.record(z.string(), dependencyStatusSchema),
  timestamp: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;
