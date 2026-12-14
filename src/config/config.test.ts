import 'reflect-metadata';
import { afterEach, describe, test } from 'bun:test';
import 'should';
import { ConfigLoader } from '../system/loader.ts';
import { RootConfig } from './root.config.ts';

const files = ['config/app/config.yaml', 'config/app/lapras.config.yaml'];
const load = () => new ConfigLoader('ATOMI_', '__', files, RootConfig).load();
const saved = process.env.ATOMI_ERROR_PORTAL__URL;
afterEach(() => {
  if (saved === undefined) delete process.env.ATOMI_ERROR_PORTAL__URL;
  else process.env.ATOMI_ERROR_PORTAL__URL = saved;
});

describe('errorPortal.url config', () => {
  test('the landscape overlay supplies a valid origin and the merged config loads', async () => {
    // Arrange
    delete process.env.ATOMI_ERROR_PORTAL__URL;

    // Act
    const cfg = await load();

    // Assert
    cfg.errorPortal.url.should.equal('https://errors.atomi.cloud');
  });

  test('env override ATOMI_ERROR_PORTAL__URL wins last', async () => {
    // Arrange
    process.env.ATOMI_ERROR_PORTAL__URL = 'http://localhost:3000';

    // Act
    const cfg = await load();

    // Assert
    cfg.errorPortal.url.should.equal('http://localhost:3000');
  });

  for (const bad of [
    'https://errors.atomi.cloud/',
    'https://errors.atomi.cloud/docs',
    'https://errors.atomi.cloud?x=1',
    'https://errors.atomi.cloud#frag',
    'ftp://errors.atomi.cloud',
    'errors.atomi.cloud',
    '',
  ]) {
    test(`fails at start for invalid url ${JSON.stringify(bad)}`, async () => {
      // Arrange
      process.env.ATOMI_ERROR_PORTAL__URL = bad;

      // Act
      const p = load();

      // Assert
      await p.should.be.rejected();
    });
  }

  test('fails at start when no landscape overlay provides it (base holds no value)', async () => {
    // Arrange
    delete process.env.ATOMI_ERROR_PORTAL__URL;
    const loader = new ConfigLoader('ATOMI_', '__', ['config/app/config.yaml'], RootConfig);

    // Act
    const p = loader.load();

    // Assert
    await p.should.be.rejected();
  });
});
