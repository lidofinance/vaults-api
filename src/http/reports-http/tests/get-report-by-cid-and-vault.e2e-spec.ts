import request from 'supertest';
import { INestApplication, HttpStatus } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { CID } from 'multiformats/cid';
import { base36 } from 'multiformats/bases/base36';
import { base58btc } from 'multiformats/bases/base58';

import { reportByVaultExample } from '../example';
import { ReportByCidAndVaultParamsDto } from '../dto/report-params.dto';
import {
  bootstrapTestApp,
  closeTestApp,
  vaultAddress,
  badVaultAddress,
  cid,
  badCid,
} from './reports-http.controller.e2e-setup';

describe('ReportsHttpController (e2e) - getReportByCidAndVault', () => {
  let app: INestApplication;
  let loggerMock;
  let vaultDbServiceMock;
  let reportDbServiceMock;
  let reportsMerkleServiceMock;

  beforeAll(async () => {
    const bootstrap = await bootstrapTestApp();
    app = bootstrap.app;

    ({ vaultDbServiceMock, reportDbServiceMock, reportsMerkleServiceMock, loggerMock } = bootstrap.mocks);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    vaultDbServiceMock.existsVaultByAddress.mockResolvedValue(true);
    reportDbServiceMock.existsByCid.mockResolvedValue(true);
    reportsMerkleServiceMock.getReportProofByVault.mockResolvedValue(reportByVaultExample);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it(`${HttpStatus.BAD_REQUEST}: invalid vaultAddress`, async () => {
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${badVaultAddress}`);
    expect(resp.status).toBe(HttpStatus.BAD_REQUEST);

    expect(vaultDbServiceMock.existsVaultByAddress).not.toHaveBeenCalled();
    expect(reportsMerkleServiceMock.getReportProofByVault).not.toHaveBeenCalled();
  });

  it.each([
    badCid,
    cid + 'a',
    'Q' + 'm'.repeat(60),
    'Qm' + '1'.repeat(44),
    'bafybe-invalid',
    CID.parse(cid).toV1().toString().slice(0, -1),
  ])(`${HttpStatus.BAD_REQUEST}: invalid cid %s`, async (invalidCid) => {
    const resp = await request(app.getHttpServer()).get(`/v1/report/${invalidCid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.BAD_REQUEST);
    expect(resp.body.message).toBe('cid must be a valid IPFS CID');

    expect(vaultDbServiceMock.existsVaultByAddress).not.toHaveBeenCalled();
    expect(reportDbServiceMock.existsByCid).not.toHaveBeenCalled();
    expect(reportsMerkleServiceMock.getReportProofByVault).not.toHaveBeenCalled();
  });

  it('rejects an extremely long CID from the request log without IPFS requests', async () => {
    const invalidCid = 'Q' + 'm'.repeat(5000);
    const params = Object.assign(new ReportByCidAndVaultParamsDto(), { cid: invalidCid, vaultAddress });
    // Check the DTO itself even when Fastify rejects the oversized route parameter first.
    expect(validateSync(params).find((error) => error.property === 'cid')?.constraints?.isCID).toBe(
      'cid must be a valid IPFS CID',
    );

    const resp = await request(app.getHttpServer()).get(
      `/v1/report/${invalidCid}/0x2df8CCb91c80c9600EA9436b1f940c48cC008ca7`,
    );
    expect([HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND]).toContain(resp.status);
    expect(vaultDbServiceMock.existsVaultByAddress).not.toHaveBeenCalled();
    expect(reportDbServiceMock.existsByCid).not.toHaveBeenCalled();
    expect(reportsMerkleServiceMock.getReportProofByVault).not.toHaveBeenCalled();
  });

  it(`${HttpStatus.NOT_FOUND}: vault does not exist`, async () => {
    vaultDbServiceMock.existsVaultByAddress.mockResolvedValue(false);
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.NOT_FOUND);

    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledTimes(1);
    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledWith(vaultAddress);

    expect(reportsMerkleServiceMock.getReportProofByVault).not.toHaveBeenCalled();
  });

  it(`${HttpStatus.OK}: cid is not present in DB -> controller returns { report: null } without IPFS fetch`, async () => {
    reportDbServiceMock.existsByCid.mockResolvedValueOnce(false);
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.OK);
    expect(resp.body).toEqual({ report: null });

    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledTimes(1);
    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledWith(vaultAddress);

    expect(reportDbServiceMock.existsByCid).toHaveBeenCalledTimes(1);
    expect(reportDbServiceMock.existsByCid).toHaveBeenCalledWith(cid);

    expect(loggerMock.warn).toHaveBeenCalledTimes(1);
    expect(reportsMerkleServiceMock.getReportProofByVault).not.toHaveBeenCalled();
  });

  it(`${HttpStatus.OK}: returns vault report`, async () => {
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.OK);
    expect(resp.body).toEqual({ report: reportByVaultExample });

    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledTimes(1);
    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledWith(vaultAddress);

    expect(reportDbServiceMock.existsByCid).toHaveBeenCalledTimes(1);
    expect(reportDbServiceMock.existsByCid).toHaveBeenCalledWith(cid);

    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledTimes(1);
    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledWith(vaultAddress, cid);
  });

  it.each([
    CID.parse(cid).toV1().toString(),
    CID.parse(cid).toV1().toString(base36),
    CID.parse(cid).toV1().toString(base58btc),
  ])(`${HttpStatus.OK}: accepts CIDv1 %s`, async (cidV1) => {
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cidV1}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.OK);
    expect(resp.body).toEqual({ report: reportByVaultExample });
    expect(reportDbServiceMock.existsByCid).toHaveBeenCalledWith(cidV1);
    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledWith(vaultAddress, cidV1);
  });

  it(`${HttpStatus.OK}: report found, vault is not present in report -> controller returns { report: null }`, async () => {
    reportsMerkleServiceMock.getReportProofByVault.mockRejectedValueOnce(new Error('Vault not found in report'));
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.OK);
    expect(resp.body).toEqual({ report: null });

    expect(loggerMock.error).toHaveBeenCalledTimes(1);
    expect(String(loggerMock.error.mock.calls[0][0])).toContain(`Failed to getReportProofByVault ${vaultAddress}`);

    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledTimes(1);
    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledWith(vaultAddress);

    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledTimes(1);
    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledWith(vaultAddress, cid);
  });

  it(`${HttpStatus.OK}: report not found -> controller returns { report: null }`, async () => {
    reportsMerkleServiceMock.getReportProofByVault.mockRejectedValueOnce(new Error('Report not found'));
    const resp = await request(app.getHttpServer()).get(`/v1/report/${cid}/${vaultAddress}`);
    expect(resp.status).toBe(HttpStatus.OK);
    expect(resp.body).toEqual({ report: null });

    expect(loggerMock.error).toHaveBeenCalledTimes(1);

    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledTimes(1);
    expect(vaultDbServiceMock.existsVaultByAddress).toHaveBeenCalledWith(vaultAddress);

    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledTimes(1);
    expect(reportsMerkleServiceMock.getReportProofByVault).toHaveBeenCalledWith(vaultAddress, cid);
  });
});
