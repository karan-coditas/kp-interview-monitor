import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { DependencyStatus, HealthResponse, ReadinessResponse } from '@ivms/shared';
import type { Response } from 'express';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.module';
import { Public } from '../auth/decorators/public.decorator';

const CHECK_TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), CHECK_TIMEOUT_MS)),
  ]);
}

/**
 * Liveness and readiness for the orchestrator and load balancer (BRD §11, DEP-03).
 * Served at the root, outside the /api/v1 prefix.
 */
@ApiTags('system')
@Controller()
@Public()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Get('health')
  health(): HealthResponse {
    return {
      status: 'ok',
      service: 'api',
      uptimeSeconds: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessResponse> {
    const [database, redis] = await Promise.all([
      withTimeout(this.prisma.isHealthy(), false),
      withTimeout(this.pingRedis(), false),
    ]);
    const checks: Record<string, DependencyStatus> = {
      database: database ? 'up' : 'down',
      redis: redis ? 'up' : 'down',
    };
    const isReady = Object.values(checks).every((status) => status === 'up');
    res.status(isReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: isReady ? 'ready' : 'not_ready',
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  private async pingRedis(): Promise<boolean> {
    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }
}
