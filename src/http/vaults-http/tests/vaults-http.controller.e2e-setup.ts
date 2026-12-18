import { Test } from '@nestjs/testing';
import { BadRequestException, INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { LOGGER_PROVIDER } from '@lido-nestjs/logger';

// Mock before imports
jest.mock('common/config', () => ({
  ConfigService: class ConfigService {},
}));

import { ConfigService } from 'common/config';
import { VaultDbService } from 'db/vault-db/vault-db.service';

import { VaultsHttpController } from '../vaults-http.controller';
import { vaultExample } from '../example';

export const vaultAddress = '0x' + '1'.repeat(40);
export const accountAddress = '0x' + '2'.repeat(40);

// A historical vault restored from reports, without any vault_states row.
export const disconnectedVaultWithoutState = {
  ...vaultExample,
  address: '0x483F347e3A986e3D85952B8F1dF84698BDeD28F8',
  isDisconnected: true,
  totalValue: null,
  liabilityStETH: null,
  liabilityShares: null,
  healthFactor: null,
  shareLimit: null,
  reserveRatioBP: null,
  forcedRebalanceThresholdBP: null,
  infraFeeBP: null,
  liquidityFeeBP: null,
  reservationFeeBP: null,
  nodeOperatorFeeRate: null,
  updatedAt: null,
  blockNumber: null,
  isReportFresh: null,
  isQuarantineActive: null,
  quarantinePendingTotalValueIncrease: null,
  quarantineStartTimestamp: null,
  quarantineEndTimestamp: null,
};

export async function bootstrapTestApp() {
  const loggerMock = {
    error: jest.fn(),
    warn: jest.fn(),
    log: jest.fn(),
    debug: jest.fn(),
    verbose: jest.fn(),
  };

  const configServiceMock = {
    jobs: {
      vaultsCronTZ: 'UTC',
      vaultsCron: '0 * * * *',
    },
  };

  const vaultDbServiceMock = {
    getVaultData: jest.fn(async () => null),
    getVaultsWithRoleAndSortingAndReportData: jest.fn(async () => ({
      lastReportMeta: null,
      totalVaults: 0,
      vaults: [],
    })),
    getLatestVaultReportStats: jest.fn(async () => null),
    getVaultReportStatsInRange: jest.fn(async () => []),
    getVaultAprSmaForDays: jest.fn(async () => null),
    getVaultsCount: jest.fn(async () => null),
    getTvl: jest.fn(async () => null),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [VaultsHttpController],
    providers: [
      { provide: LOGGER_PROVIDER, useValue: loggerMock },
      { provide: ConfigService, useValue: configServiceMock },
      { provide: VaultDbService, useValue: vaultDbServiceMock },
    ],
  }).compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI });

  // errors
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

  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return {
    app: app as INestApplication,
    mocks: { loggerMock, configServiceMock, vaultDbServiceMock },
  };
}

export async function closeTestApp(app: INestApplication) {
  await app.getHttpAdapter().close();
  await app.close();
}
