import { readinessResponseSchema, type ReadinessResponse } from '@ivms/shared';

/**
 * Reads API readiness. 503 still carries a valid body, so it is parsed rather
 * than treated as a transport error. The shared Zod schema guards the contract.
 */
export async function fetchReadiness(signal?: AbortSignal): Promise<ReadinessResponse> {
  const res = await fetch('/ready', { signal, headers: { accept: 'application/json' } });
  if (!res.ok && res.status !== 503) {
    throw new Error(`Readiness check failed with HTTP ${res.status}`);
  }
  return readinessResponseSchema.parse(await res.json());
}
