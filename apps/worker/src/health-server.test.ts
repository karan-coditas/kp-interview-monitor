import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createHealthServer, type ReadinessChecks } from './health-server';

async function start(checks: ReadinessChecks) {
  const server = createHealthServer(checks);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

describe('worker health server', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  it('reports liveness', async () => {
    const { server, baseUrl } = await start({});
    close = () => server.close();
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', service: 'worker' });
  });

  it('returns 503 when a dependency is down or throws', async () => {
    const { server, baseUrl } = await start({
      database: async () => true,
      redis: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    close = () => server.close();
    const res = await fetch(`${baseUrl}/ready`);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      status: 'not_ready',
      checks: { database: 'up', redis: 'down' },
    });
  });
});
