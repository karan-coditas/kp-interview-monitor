import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CandidatesModule } from './candidates/candidates.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { ConfigModule } from './config/config.module';
import { ENV, type Env } from './config/env';
import { GatewayModule } from './gateway/gateway.module';
import { HealthModule } from './health/health.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { UploadsModule } from './uploads/uploads.module';
import { InterviewerModule } from './interviewer/interviewer.module';
import { SlotsModule } from './slots/slots.module';
import { VisitsModule } from './visits/visits.module';

@Module({
  imports: [
    ConfigModule,
    // Global rate-limiter (US-01-09, US-06-10): default 100 req / 60 s per IP.
    // Sensitive endpoints override this with @Throttle({ default: { limit, ttl } }).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: { url: env.REDIS_URL },
      }),
    }),
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          transport:
            env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
          redact: ['req.headers.authorization', 'req.headers.cookie'],
          autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
        },
      }),
    }),
    PrismaModule,
    RedisModule,
    AuthModule,
    HealthModule,
    GatewayModule,
    AdminModule,
    CandidatesModule,
    NotificationsModule,
    UploadsModule,
    VisitsModule,
    SlotsModule,
    InterviewerModule,
  ],
  providers: [
    // Global guards: JWT check first, then role check. Routes decorated with
    // @Public() skip JWT entirely; routes with no @Roles() decorator pass role check.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Enforce ThrottlerModule limits globally (US-01-09).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
