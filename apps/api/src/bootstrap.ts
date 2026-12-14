import { type INestApplication, RequestMethod } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX } from '@ivms/shared';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter';

export interface ConfigureAppOptions {
  corsOrigins: string[];
  enableSwagger: boolean;
}

/** Applies the cross-cutting HTTP conventions; shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication, options: ConfigureAppOptions): void {
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'ready', method: RequestMethod.GET },
    ],
  });
  app.use(cookieParser());
  app.use(helmet());
  app.enableCors({ origin: options.corsOrigins, credentials: true });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  if (options.enableSwagger) {
    const config = new DocumentBuilder()
      .setTitle('IVMS API')
      .setDescription('Interview Visitor Management System REST API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
  }
}
