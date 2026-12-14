import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { ENV, type Env } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const env = app.get<Env>(ENV);
  configureApp(app, {
    corsOrigins: env.CORS_ORIGINS,
    enableSwagger: env.NODE_ENV !== 'production',
  });

  await app.listen(env.API_PORT, '0.0.0.0');
}

void bootstrap();
