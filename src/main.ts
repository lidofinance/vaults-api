import * as Sentry from '@sentry/node';
import { NestFactory, Reflector } from '@nestjs/core';
import {
  ShutdownSignal,
  ValidationPipe,
  VersioningType,
  ClassSerializerInterceptor,
  BadRequestException,
} from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { LOGGER_PROVIDER } from '@lido-nestjs/logger';

import { AppModule, APP_DESCRIPTION, APP_NAME, APP_VERSION } from 'app';
import { ConfigService } from 'common/config';
import { redirectConsoleToLogger } from 'common/logger';
import { createSentryEventMasker } from 'common/sentry';
import { registerSecretsRotationRestart } from 'common/shutdown';
import { SWAGGER_URL } from 'http/common/swagger';
import { TRUST_PROXY } from 'http/common/throttler/trust-proxy';
import { swaggerCacheControlHook } from 'http/common/hooks';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ forceCloseConnections: true, trustProxy: TRUST_PROXY }),
    {
      bufferLogs: true,
    },
  );

  // config
  const configService: ConfigService = app.get(ConfigService);
  const environment = configService.get('NODE_ENV');
  const appPort = configService.get('PORT');
  const corsWhitelist = configService.get('CORS_WHITELIST_REGEXP');
  const sentryDsn = configService.get('SENTRY_DSN');

  // versions
  app.enableVersioning({ type: VersioningType.URI });

  // logger
  const logger = app.get(LOGGER_PROVIDER);
  app.useLogger(logger);
  redirectConsoleToLogger(logger);

  // sentry
  const release = `${APP_NAME}@${APP_VERSION}`;
  Sentry.init({
    dsn: sentryDsn,
    release,
    environment,
    // Error messages and http breadcrumbs carry EL/CL urls with api keys in the path,
    // so events go through the same secrets list as the logger before leaving the process.
    beforeSend: createSentryEventMasker(configService.secrets),
    // Console breadcrumbs only duplicate what the logger already reports, and they are how
    // third-party console.* output reaches Sentry — masked now, but still noise.
    integrations: (integrations) => integrations.filter((integration) => integration.name !== 'Console'),
  });

  // interceptors
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // cors
  if (corsWhitelist !== '') {
    const whitelistRegexp = new RegExp(corsWhitelist);

    app.enableCors({
      origin(origin, callback) {
        if (!origin || whitelistRegexp.test(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'), false);
        }
      },
    });
  }

  // errors.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) => {
        // By default class-validator returns an array of error messages.
        // Flatten them into a single string for cleaner API responses.
        const messages = errors
          .map((err) => Object.values(err.constraints || {}))
          .flat()
          .join('. ');

        return new BadRequestException(messages);
      },
    }),
  );

  // swagger
  const swaggerConfig = new DocumentBuilder().setTitle(APP_DESCRIPTION).setVersion(APP_VERSION).build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(SWAGGER_URL, app, swaggerDocument);

  // Swagger registers its routes directly on the Fastify adapter, so they bypass
  // CacheControlHeadersInterceptor: the UI, swagger-ui-init.js, -json and -yaml go
  // out with no Cache-Control at all, while the static assets get `public, max-age=0`
  // from @fastify/static. The hook sets a single explicit policy for all of them.
  app.getHttpAdapter().getInstance().addHook('onSend', swaggerCacheControlHook);

  // TERM/INT are the orchestrator's normal stop signals; OpenBao secret-rotation
  // restarts are file-based (no signal path from the injector sidecar).
  app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], {
    useProcessExit: true,
  });
  registerSecretsRotationRestart(app, logger);

  // app
  await app.listen(appPort, '0.0.0.0');
}
bootstrap();
