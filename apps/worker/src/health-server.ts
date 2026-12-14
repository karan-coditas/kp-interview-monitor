import type { DependencyStatus, HealthResponse, ReadinessResponse } from '@ivms/shared';
import { createServer, type Server } from 'node:http';

export type ReadinessChecks = Record<string, () => Promise<boolean>>;

/**
 * Internal liveness/readiness endpoint for the orchestrator (DEP-03, NFR-14).
 * The worker has no public HTTP API; this port is not exposed outside the
 * container network.
 */
export function createHealthServer(checks: ReadinessChecks): Server {
  return createServer((req, res) => {
    void (async () => {
      if (req.method === 'GET' && req.url === '/health') {
        const body: HealthResponse = {
          status: 'ok',
          service: 'worker',
          uptimeSeconds: process.uptime(),
          timestamp: new Date().toISOString(),
        };
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
        return;
      }

      if (req.method === 'GET' && req.url === '/ready') {
        const entries = await Promise.all(
          Object.entries(checks).map(async ([name, check]): Promise<[string, DependencyStatus]> => {
            const up = await check().catch(() => false);
            return [name, up ? 'up' : 'down'];
          }),
        );
        const results = Object.fromEntries(entries);
        const isReady = entries.every(([, status]) => status === 'up');
        const body: ReadinessResponse = {
          status: isReady ? 'ready' : 'not_ready',
          checks: results,
          timestamp: new Date().toISOString(),
        };
        res
          .writeHead(isReady ? 200 : 503, { 'content-type': 'application/json' })
          .end(JSON.stringify(body));
        return;
      }

      res.writeHead(404).end();
    })();
  });
}
