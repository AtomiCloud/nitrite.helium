import 'reflect-metadata';
import { afterEach, describe, test } from 'bun:test';
import 'should';
import { ConfigLoader } from '../system/loader.ts';
import { RootConfig } from './root.config.ts';

const files = ['config/app/config.yaml', 'config/app/lapras.config.yaml'];
const load = () => new ConfigLoader('ATOMI_', '__', files, RootConfig).load();
const saved = process.env.ATOMI_ERROR_PORTAL__URL;
afterEach(() => {
  if (saved === undefined) Reflect.deleteProperty(process.env, 'ATOMI_ERROR_PORTAL__URL');
  else process.env.ATOMI_ERROR_PORTAL__URL = saved;
});

describe('errorPortal.url config', () => {
  test('the landscape overlay supplies a valid origin and the merged config loads', async () => {
    // Arrange
    Reflect.deleteProperty(process.env, 'ATOMI_ERROR_PORTAL__URL');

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
    'HTTPS://errors.atomi.cloud',
    'https://Errors.Atomi.Cloud',
    'https://errors.atomi.cloud:443',
    'https://user:pw@errors.atomi.cloud',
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
    Reflect.deleteProperty(process.env, 'ATOMI_ERROR_PORTAL__URL');
    const loader = new ConfigLoader('ATOMI_', '__', ['config/app/config.yaml'], RootConfig);

    // Act
    const p = loader.load();

    // Assert
    await p.should.be.rejected();
  });
});

describe('landscape-aware validation of the merged config', () => {
  const loadIn = (landscapeFile: string) =>
    new ConfigLoader('ATOMI_', '__', ['config/app/config.yaml', landscapeFile], RootConfig).load();

  test('plain http errorPortal.url is refused outside the local landscape', async () => {
    // Arrange
    process.env.ATOMI_ERROR_PORTAL__URL = 'http://errors.example.test';

    // Act
    const p = loadIn('config/app/pichu.config.yaml');

    // Assert
    await p.should.be.rejected();
  });

  test('https errorPortal.url is accepted in a serving landscape', async () => {
    // Arrange
    process.env.ATOMI_ERROR_PORTAL__URL = 'https://errors.example.test';

    // Act
    const cfg = await loadIn('config/app/pichu.config.yaml');

    // Assert
    cfg.errorPortal.url.should.equal('https://errors.example.test');
  });

  test('the kv.live endpoint is required and must be host:port', async () => {
    // Arrange
    const saved = process.env.ATOMI_KV__LIVE__ENDPOINTS__0;
    process.env.ATOMI_KV__LIVE__ENDPOINTS__0 = 'no-port';

    // Act
    const p = load();

    // Assert
    try {
      await p.should.be.rejected();
    } finally {
      if (saved === undefined) Reflect.deleteProperty(process.env, 'ATOMI_KV__LIVE__ENDPOINTS__0');
      else process.env.ATOMI_KV__LIVE__ENDPOINTS__0 = saved;
    }
  });
});

describe('every shipped landscape overlay merges into a valid config', () => {
  for (const dir of ['config/app', 'infra/cron_chart/app', 'infra/root_chart/app']) {
    for (const landscape of ['lapras', 'tauros', 'pichu', 'pikachu', 'raichu']) {
      test(`${dir}/${landscape}`, async () => {
        // Arrange
        Reflect.deleteProperty(process.env, 'ATOMI_ERROR_PORTAL__URL');
        const loader = new ConfigLoader(
          'ATOMI_',
          '__',
          [`${dir}/config.yaml`, `${dir}/${landscape}.config.yaml`],
          RootConfig,
        );

        // Act
        const cfg = await loader.load();

        // Assert
        cfg.app.landscape.should.equal(landscape);
        cfg.errorPortal.url.should.startWith('https://');
      });
    }
  }
});
