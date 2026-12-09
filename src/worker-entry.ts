import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { LOGGER_PROVIDER } from '@lido-nestjs/logger';
import { ShutdownSignal } from '@nestjs/common';

import { ConfigService } from 'common/config';
import { logMaskedStartupConfig } from 'common/config/log-masked-envs';
import { PrometheusService } from 'common/prometheus';
import { redirectConsoleToLogger } from 'common/logger';
import { registerSecretsRotationRestart } from 'common/shutdown';
import { TRUST_PROXY } from 'http/common/throttler/trust-proxy';

import { AppJobModule } from './app-job';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppJobModule,
    new FastifyAdapter({ forceCloseConnections: true, trustProxy: TRUST_PROXY }),
    {
      bufferLogs: true,
    },
  );

  // config
  const configService: ConfigService = app.get(ConfigService);
  const appPort = configService.get('WORKER_PORT');

  // logger
  const logger = app.get(LOGGER_PROVIDER);
  app.useLogger(logger);
  redirectConsoleToLogger(logger);

  // Masked config for this process
  logMaskedStartupConfig(configService, app.get(PrometheusService), logger);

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
