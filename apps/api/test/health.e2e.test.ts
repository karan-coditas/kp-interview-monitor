import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { healthResponseSchema, problemDetailsSchema, readinessResponseSchema } from '@ivms/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../src/bootstrap';
import { HealthController } from '../src/health/health.controller';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/redis/redis.module';

describe('Health endpoints and HTTP conventions', () => {
  let app: INestApplication;
  const deps = { dbUp: true, redisUp: true };

  beforeEach(async () => {
    deps.dbUp = true;
    deps.redisUp = true;

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: { isHealthy: async () => deps.dbUp } },
        {
          provide: REDIS_CLIENT,
          useValue: {
            status: 'ready',
            ping: async () => {
              if (!deps.redisUp) throw new Error('connection refused');
              return 'PONG';
            },
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, { corsOrigins: ['http://localhost:5173'], enableSwagger: false });
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /health returns 200 at the root, outside /api/v1', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(healthResponseSchema.parse(res.body).service).toBe('api');
  });

  it('GET /ready returns 200 when database and redis are up', async () => {
    const res = await request(app.getHttpServer()).get('/ready').expect(200);
    expect(readinessResponseSchema.parse(res.body)).toMatchObject({
      status: 'ready',
      checks: { database: 'up', redis: 'up' },
    });
  });

  it('GET /ready returns 503 when redis is down', async () => {
    deps.redisUp = false;
    const res = await request(app.getHttpServer()).get('/ready').expect(503);
    expect(res.body).toMatchObject({ status: 'not_ready', checks: { redis: 'down' } });
  });

  it('unknown routes return RFC 9457 problem details', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(problemDetailsSchema.parse(res.body)).toMatchObject({ status: 404, title: 'Not Found' });
  });

  it('sets Helmet security headers', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
