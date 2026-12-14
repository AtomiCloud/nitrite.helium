import { describe, test } from 'bun:test';
import 'should';
import { destinationsFor, streamProxies } from './destinations.ts';
import { EffectPolicy } from './effect_policy.ts';
import type { RootConfig } from '../config/root.config.ts';

const cfg = (over: { logto?: string; redis?: string; zinc?: string } = {}): RootConfig =>
  ({
    zinc: { scheme: 'http', domain: over.zinc ?? 'zinc-api' },
    auth: {
      logto: {
        tokenEndpoint: over.logto ?? 'http://logto:3001/oidc/token',
        clientId: 'c',
        clientSecret: 's',
        resource: 'https://api.nitrite.local',
      },
    },
    kv: new Map([['live', { endpoints: new Map([['0', over.redis ?? 'redis-fixture:6379']]) }]]),
    app: {
      landscape: 'lapras',
      searcher: { apiUrl: 'http://ktmb.fixture.local', appUrl: 'http://ktmb.fixture.local' },
    },
  }) as unknown as RootConfig;

const denial = (c: RootConfig, command: Parameters<typeof destinationsFor>[1], dryRun = false, env = {}) =>
  new EffectPolicy('lapras', true, destinationsFor(c, command, { dryRun, env })).denial(command);

describe('effective destinations checked by each command', () => {
  test('all-fixture bindings are allowed with the opt-in', () => {
    // Arrange / Act / Assert
    for (const c of ['refunder', 'reverter', 'login', 'multi-watch-mobile'] as const)
      (denial(cfg(), c) === undefined).should.be.true();
  });

  test('refunder/reverter: a real Logto token endpoint (config or env overlay) is refused', () => {
    // Arrange
    const real = cfg({ logto: 'https://auth.example.com/oidc/token' });

    // Act / Assert
    (denial(real, 'refunder') ?? '').should.containEql('auth.example.com');
    (
      denial(cfg(), 'reverter', false, { NITRITE_AUTH__TOKEN_ENDPOINT: 'https://auth.example.com/t' }) ?? ''
    ).should.containEql('auth.example.com');
  });

  test('non-dry mobile multi-watch is refused when Redis is not a fixture; dry-run does not touch Redis', () => {
    // Arrange
    const real = cfg({ redis: 'redis.prod.example.com:6379' });

    // Act / Assert
    (denial(real, 'multi-watch-mobile', false) ?? '').should.containEql('redis.prod.example.com');
    (denial(real, 'multi-watch-mobile', true) === undefined).should.be.true();
  });

  test('a real Zinc host is refused for refunder', () => {
    // Arrange / Act / Assert
    (denial(cfg({ zinc: 'api.zinc.example.com' }), 'refunder') ?? '').should.containEql('api.zinc.example.com');
  });
});

describe('proxies are part of the effective destinations', () => {
  test('login --proxy and mobile stream proxies (explicit or pooled) must be fixtures too', () => {
    // Arrange
    const c = cfg();
    (c.app.searcher as { proxy?: string }).proxy = 'http://proxy.fixture.local:8080;http://proxy.real.example.com:8080';

    // Act
    const loginReal = new EffectPolicy(
      'lapras',
      true,
      destinationsFor(c, 'login', { proxies: ['http://p.example.com:1'] }),
    );
    const streamPool = streamProxies(c, [{ proxy: true }]);
    const streamExplicit = streamProxies(c, [{ proxy: 'http://u:p@px.fixture.local:3128' }]);
    // a mixed run: the full cross-product is fenced, including web streams next to a mobile one
    const mixed = streamProxies(c, [
      { proxy: 'http://px.fixture.local:3128' },
      { proxy: 'http://web.example.com:1' },
      {},
    ]);

    // Assert
    (loginReal.denial('login') ?? '').should.containEql('p.example.com');
    streamPool.should.eql(['http://proxy.fixture.local:8080', 'http://proxy.real.example.com:8080']);
    (
      new EffectPolicy(
        'lapras',
        true,
        destinationsFor(c, 'multi-watch-mobile', { dryRun: true, proxies: streamPool }),
      ).denial('mw') ?? ''
    ).should.containEql('proxy.real.example.com');
    (
      new EffectPolicy(
        'lapras',
        true,
        destinationsFor(c, 'multi-watch-mobile', { dryRun: true, proxies: streamExplicit }),
      ).denial('mw') === undefined
    ).should.be.true();
    mixed.should.eql(['http://px.fixture.local:3128', 'http://web.example.com:1']);
    (
      new EffectPolicy(
        'lapras',
        true,
        destinationsFor(c, 'multi-watch-mobile', { dryRun: true, proxies: mixed }),
      ).denial('mw') ?? ''
    ).should.containEql('web.example.com');
  });
});

describe('web upstream origin in a mixed run (N03)', () => {
  test('a run with web streams is refused in fixture-only mode because the web origin is the real KTMB host', () => {
    // Arrange
    const c = cfg();

    // Act
    const withWeb = new EffectPolicy(
      'lapras',
      true,
      destinationsFor(c, 'multi-watch-mobile', { dryRun: true, hasWebStreams: true }),
    );
    const mobileOnly = new EffectPolicy('lapras', true, destinationsFor(c, 'multi-watch-mobile', { dryRun: true }));
    const hosted = new EffectPolicy('pichu', false, destinationsFor(c, 'multi-watch-mobile', { hasWebStreams: true }));

    // Assert
    (withWeb.denial('mw') ?? '').should.containEql('shuttleonline.ktmb.com.my');
    (mobileOnly.denial('mw') === undefined).should.be.true();
    (hosted.denial('mw') === undefined).should.be.true();
  });
});
