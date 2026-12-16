import { describe, test } from 'bun:test';
import 'should';
import { LogtoAuth } from './auth.ts';
import { InMemoryTokenCache } from './token_cache.ts';
import { applyAuthEnv, authNotConfigured, type LogtoConfig } from '../config/auth/logto.config.ts';

const SECRET = 's3cr3t-value';
const cfg: LogtoConfig = {
  tokenEndpoint: 'http://localhost:3001/oidc/token',
  clientId: 'cid',
  clientSecret: SECRET,
  resource: 'https://api.nitrite.local',
  scopes: 'tin',
  timeoutSeconds: 2,
};

const ok = (token: string, ttl = 3600) =>
  new Response(
    JSON.stringify({
      access_token: token,
      token_type: 'Bearer',
      expires_in: ttl,
    }),
    { status: 200 },
  );

const errOf = async (a: LogtoAuth): Promise<Error | undefined> =>
  a.Token().then(
    () => undefined,
    (x: Error) => x,
  );

/** A fake token endpoint whose responses are released by the test (no sleeping). */
const deferred = () => {
  let release!: (r: Response) => void;
  const promise = new Promise<Response>(res => {
    release = res;
  });
  return { promise, release };
};

describe('LogtoAuth', () => {
  test('sends client_credentials with Basic auth, resource and scope', async () => {
    // Arrange
    let url = '';
    let init: RequestInit = {};
    const a = new LogtoAuth(cfg, async (u, i) => {
      url = u;
      init = i;
      return ok('tok1');
    });

    // Act
    const token = await a.Token();

    // Assert
    token.should.equal('tok1');
    url.should.equal(cfg.tokenEndpoint);
    init.method!.should.equal('POST');
    const h = init.headers as Record<string, string>;
    h.Authorization.should.equal(`Basic ${Buffer.from(`cid:${SECRET}`).toString('base64')}`);
    h['Content-Type'].should.equal('application/x-www-form-urlencoded');
    const body = new URLSearchParams(init.body as string);
    body.get('grant_type')!.should.equal('client_credentials');
    body.get('resource')!.should.equal('https://api.nitrite.local');
    body.get('scope')!.should.equal('tin');
    (body.get('client_secret') === null).should.be.true();
    (init.signal !== undefined).should.be.true();
  });

  test('defaults scope to tin and always sends the resource audience', async () => {
    // Arrange
    let body = new URLSearchParams();
    const a = new LogtoAuth({ ...cfg, scopes: '' }, async (_u, i) => {
      body = new URLSearchParams(i.body as string);
      return ok('t');
    });

    // Act
    await a.Token();

    // Assert
    body.get('resource')!.should.equal('https://api.nitrite.local');
    body.get('scope')!.should.equal('tin');
  });

  test('caches until skew before expiry then refreshes', async () => {
    // Arrange
    let n = 0;
    let now = 1_000_000;
    const a = new LogtoAuth(
      cfg,
      async () => ok(`tok${++n}`, 100),
      () => now,
    );

    // Act
    const first = await a.Token();
    const second = await a.Token();
    const callsWhileFresh = n;
    now += 75_000; // inside 30s skew of 100s expiry
    const third = await a.Token();

    // Assert
    first.should.equal('tok1');
    second.should.equal('tok1');
    callsWhileFresh.should.equal(1);
    third.should.equal('tok2');
    n.should.equal(2);
  });

  test('concurrent callers share one request', async () => {
    // Arrange
    let n = 0;
    const gate = deferred();
    const a = new LogtoAuth(cfg, async () => {
      n++;
      return gate.promise;
    });

    // Act: all callers register before the fake endpoint answers
    const pending = Array.from({ length: 25 }, () => a.Token());
    gate.release(ok('tok'));
    const r = await Promise.all(pending);

    // Assert
    new Set(r).should.eql(new Set(['tok']));
    n.should.equal(1);
  });

  test('failure is not cached and recovers', async () => {
    // Arrange
    let n = 0;
    const a = new LogtoAuth(cfg, async () => (++n === 1 ? new Response('', { status: 503 }) : ok('ok')));

    // Act
    const e = await errOf(a);
    const recovered = await a.Token();

    // Assert
    e!.message.should.containEql('status 503');
    recovered.should.equal('ok');
  });

  test('uses an injected token cache', async () => {
    // Arrange
    const cache = new InMemoryTokenCache();
    cache.put('preset', 10_000);
    let called = false;
    const a = new LogtoAuth(
      cfg,
      async () => {
        called = true;
        return ok('x');
      },
      () => 0,
      cache,
    );

    // Act
    const token = await a.Token();

    // Assert
    token.should.equal('preset');
    called.should.be.false();
  });

  const bad: Record<string, () => Response> = {
    '401 json': () =>
      new Response(JSON.stringify({ error: 'invalid_client' }), {
        status: 401,
      }),
    '500 html echoing secret': () => new Response(`<html>${SECRET}</html>`, { status: 500 }),
    'bad json': () => new Response('nope', { status: 200 }),
    'no token': () =>
      new Response(JSON.stringify({ token_type: 'Bearer', expires_in: 5 }), {
        status: 200,
      }),
    'no expiry': () => new Response(JSON.stringify({ access_token: 't', token_type: 'Bearer' }), { status: 200 }),
    'wrong type': () =>
      new Response(JSON.stringify({ access_token: 't', token_type: 'mac', expires_in: 5 }), { status: 200 }),
  };
  for (const [name, mk] of Object.entries(bad)) {
    test(`error never leaks secret: ${name}`, async () => {
      // Arrange
      const a = new LogtoAuth(cfg, async () => mk());

      // Act
      const e = await errOf(a);

      // Assert
      (e !== undefined).should.be.true();
      e!.message.should.not.containEql(SECRET);
    });
  }

  test('network error / timeout is sanitized', async () => {
    // Arrange
    const a = new LogtoAuth({ ...cfg, timeoutSeconds: 0.05 }, (u, i) => {
      return new Promise((_res, rej) => {
        i.signal!.addEventListener('abort', () => rej(new Error(`boom ${u} ${SECRET}`)));
      });
    });

    // Act
    const e = await errOf(a);

    // Assert
    (e !== undefined).should.be.true();
    e!.message.should.not.containEql(SECRET);
    e!.message.should.not.containEql('localhost');
  });

  test('requires endpoint, credentials and the Zinc audience resource', () => {
    // Arrange / Act / Assert
    (() => new LogtoAuth({ ...cfg, tokenEndpoint: '' })).should.throw();
    (() => new LogtoAuth({ ...cfg, clientSecret: '' })).should.throw();
    (() => new LogtoAuth({ ...cfg, clientId: '' })).should.throw();
    (() => new LogtoAuth({ ...cfg, resource: '' })).should.throw(/resource/);
    (() => new LogtoAuth({ ...cfg, resource: '   ' })).should.throw(/resource/);
    (() =>
      new LogtoAuth({
        ...cfg,
        resource: undefined as unknown as string,
      })).should.throw(/resource/);
  });
});

describe('applyAuthEnv', () => {
  test('overlays NITRITE_AUTH__* and ignores empties', () => {
    // Arrange
    const env = {
      NITRITE_AUTH__CLIENT_ID: 'x',
      NITRITE_AUTH__CLIENT_SECRET: 'y',
      NITRITE_AUTH__TOKEN_ENDPOINT: '',
      NITRITE_AUTH__TIMEOUT_SECONDS: '7',
      NITRITE_AUTH__SCOPES: 'a b',
      NITRITE_AUTH__RESOURCE: 'https://api.example.test',
    };

    // Act
    const out = applyAuthEnv(cfg, env);

    // Assert
    out.clientId.should.equal('x');
    out.clientSecret.should.equal('y');
    out.tokenEndpoint.should.equal(cfg.tokenEndpoint);
    out.timeoutSeconds!.should.equal(7);
    out.scopes!.should.equal('a b');
    out.resource.should.equal('https://api.example.test');
  });
});

describe('LogtoAuth scopes', () => {
  test('sends scope only when configured', async () => {
    // Arrange
    let body = new URLSearchParams();
    const a = new LogtoAuth({ ...cfg, scopes: ' read:x write:y ' }, async (_u, i) => {
      body = new URLSearchParams(i.body as string);
      return ok('t');
    });

    // Act
    await a.Token();

    // Assert
    body.get('scope')!.should.equal('read:x write:y');
  });
});

describe('LogtoAuth response-reflects-secret and timing', () => {
  test('secret in OAuth error / error_description / token_type is never surfaced', async () => {
    // Arrange
    const makers = [
      () => new Response(JSON.stringify({ error: SECRET, error_description: SECRET }), { status: 400 }),
      () =>
        new Response(
          JSON.stringify({
            error: 'invalid_client',
            error_description: SECRET,
          }),
          { status: 401 },
        ),
      () =>
        new Response(
          JSON.stringify({
            access_token: 't',
            token_type: SECRET,
            expires_in: 60,
          }),
          { status: 200 },
        ),
    ];

    for (const mk of makers) {
      // Act
      const e = await errOf(new LogtoAuth(cfg, async () => mk()));

      // Assert
      (e !== undefined).should.be.true();
      e!.message.should.not.containEql(SECRET);
    }
  });

  test('allowlisted OAuth error code is kept, unknown dropped', async () => {
    // Arrange
    const known = new LogtoAuth(
      cfg,
      async () =>
        new Response(JSON.stringify({ error: 'invalid_client' }), {
          status: 401,
        }),
    );
    const unknown = new LogtoAuth(cfg, async () => new Response(JSON.stringify({ error: 'weird' }), { status: 400 }));

    // Act
    const e1 = await errOf(known);
    const e2 = await errOf(unknown);

    // Assert
    e1!.message.should.equal('logto token endpoint returned status 401 (invalid_client)');
    e2!.message.should.equal('logto token endpoint returned status 400');
  });

  test('body read failure is a sanitized request error, not a validation error', async () => {
    // Arrange
    const a = new LogtoAuth(cfg, async () => {
      const r = new Response('x');
      (r as unknown as { text: () => Promise<string> }).text = () => Promise.reject(new Error(`reset ${SECRET}`));
      return r;
    });

    // Act
    const e = await errOf(a);

    // Assert
    e!.message.should.containEql('logto token request failed');
    e!.message.should.not.containEql(SECRET);
    e!.message.should.not.containEql('no access_token');
  });

  test('expiry is measured from request start, not response arrival', async () => {
    // Arrange
    let now = 0;
    let n = 0;
    const a = new LogtoAuth(
      { ...cfg, timeoutSeconds: 60 },
      async () => {
        now += 45_000; // slow response
        return ok(`tok${++n}`, 60);
      },
      () => now,
    );

    // Act
    await a.Token();
    now += 1_000; // t=46s: start-based expiry is 60-30=30s => already stale
    const second = await a.Token();

    // Assert
    second.should.equal('tok2');
  });
});

describe('final M2M binding validation', () => {
  test('rejects non-http(s), credentialed, insecure-remote and malformed endpoints/resources before any network use', () => {
    // Arrange
    let called = false;
    const spy = async () => {
      called = true;
      return ok('x');
    };
    const bad: Partial<LogtoConfig>[] = [
      { tokenEndpoint: 'ftp://logto.example.com/oidc/token' },
      { tokenEndpoint: 'http://logto.example.com/oidc/token' },
      { tokenEndpoint: 'https://u:p@logto.example.com/oidc/token' },
      { tokenEndpoint: 'not a url' },
      { resource: 'api-without-scheme' },
      { resource: 'https://api.example.com/#frag' },
    ];

    // Act / Assert
    for (const b of bad) (() => new LogtoAuth({ ...cfg, ...b }, spy)).should.throw();
    called.should.be.false();
  });

  test('accepts https remotes and local/in-cluster http hosts', () => {
    // Arrange / Act / Assert
    (() =>
      new LogtoAuth({
        ...cfg,
        tokenEndpoint: 'https://logto.example.com/oidc/token',
      })).should.not.throw();
    (() =>
      new LogtoAuth({
        ...cfg,
        tokenEndpoint: 'http://logto/oidc/token',
      })).should.not.throw();
    (() =>
      new LogtoAuth({
        ...cfg,
        tokenEndpoint: 'http://auth.nitrite.lvh.me:3001/oidc/token',
      })).should.not.throw();
  });

  test('a token reply that is not a JSON object is a sanitized error, not a crash', async () => {
    // Arrange
    const replies = ['null', '[]', '"str"', '42'];

    for (const body of replies) {
      // Act
      const e = await errOf(new LogtoAuth(cfg, async () => new Response(body, { status: 200 })));

      // Assert
      e!.message.should.containEql('no access_token');
    }
  });
});

describe('explicit config and reply types are validated, not coerced', () => {
  test('a malformed or out-of-range TIMEOUT_SECONDS override is an error, not a silent fallback', () => {
    // Arrange
    const bad = ['abc', '0', '-5', '301', 'Infinity', '1e9', ' '];

    // Act / Assert
    for (const t of bad)
      (() => applyAuthEnv(cfg, { NITRITE_AUTH__TIMEOUT_SECONDS: t })).should.throw(/TIMEOUT_SECONDS/);
    applyAuthEnv(cfg, { NITRITE_AUTH__TIMEOUT_SECONDS: '12.5' }).timeoutSeconds!.should.equal(12.5);
  });

  test('config timeoutSeconds outside the supported range is rejected at construction', () => {
    // Arrange / Act / Assert
    (() => new LogtoAuth({ ...cfg, timeoutSeconds: 9999 })).should.throw(/timeoutSeconds/);
    (() => new LogtoAuth({ ...cfg, timeoutSeconds: Number.NaN })).should.throw(/timeoutSeconds/);
  });

  test('expires_in must be a finite number in range; strings and absurd values are rejected', async () => {
    // Arrange
    const replies = [
      { access_token: 't', token_type: 'Bearer', expires_in: '3600' },
      { access_token: 't', token_type: 'Bearer', expires_in: 1e12 },
      { access_token: 't', token_type: 'Bearer', expires_in: null },
      { access_token: 't', token_type: 'Bearer', expires_in: true },
    ];

    for (const r of replies) {
      // Act
      const e = await errOf(new LogtoAuth(cfg, async () => new Response(JSON.stringify(r), { status: 200 })));

      // Assert
      e!.message.should.containEql('expires_in');
    }
  });
});

describe('optional-field behaviour is defined and malformed supplied values are rejected', () => {
  test('an explicit empty TIMEOUT_SECONDS is an error; unset or blank string overrides keep the configured value', () => {
    // Arrange / Act / Assert
    (() => applyAuthEnv(cfg, { NITRITE_AUTH__TIMEOUT_SECONDS: '' })).should.throw(/TIMEOUT_SECONDS/);
    applyAuthEnv(cfg, {}).timeoutSeconds!.should.equal(cfg.timeoutSeconds);
    applyAuthEnv(cfg, { NITRITE_AUTH__SCOPES: '' }).scopes!.should.equal(cfg.scopes);
  });

  test('a present token_type must be the string "bearer"; absent is allowed', async () => {
    // Arrange
    const withType = (t: unknown) =>
      new Response(JSON.stringify({ access_token: 't', token_type: t, expires_in: 60 }), { status: 200 });
    const absent = new Response(JSON.stringify({ access_token: 't', expires_in: 60 }), { status: 200 });

    // Act
    const bad = [];
    for (const t of [123, null, true, ['bearer'], {}, 'mac']) {
      bad.push(await errOf(new LogtoAuth(cfg, async () => withType(t))));
    }
    const ok1 = await new LogtoAuth(cfg, async () => absent).Token();
    const ok2 = await new LogtoAuth(cfg, async () => withType('Bearer')).Token();

    // Assert
    for (const e of bad) e!.message.should.containEql('token_type');
    ok1.should.equal('t');
    ok2.should.equal('t');
  });
});

describe('env spelling alignment with the chart (G10)', () => {
  test('HELIUM_-prefixed names (what envFrom: helium provides to pollee Jobs) are read', () => {
    // Arrange
    const env = {
      HELIUM_NITRITE_AUTH__TOKEN_ENDPOINT: 'https://logto.example.com/oidc/token',
      HELIUM_NITRITE_AUTH__CLIENT_ID: 'pid',
      HELIUM_NITRITE_AUTH__CLIENT_SECRET: 'psecret',
      HELIUM_NITRITE_AUTH__RESOURCE: 'https://api.example.com',
      HELIUM_NITRITE_AUTH__SCOPES: 'tin',
      HELIUM_NITRITE_AUTH__TIMEOUT_SECONDS: '15',
    };

    // Act
    const out = applyAuthEnv({ ...cfg, clientId: '', clientSecret: '' }, env);

    // Assert
    out.clientId.should.equal('pid');
    out.clientSecret.should.equal('psecret');
    out.tokenEndpoint.should.equal('https://logto.example.com/oidc/token');
    out.resource.should.equal('https://api.example.com');
    out.timeoutSeconds!.should.equal(15);
  });

  test('the prefixed spelling wins over the unprefixed fallback; a bad prefixed timeout is still an error', () => {
    // Arrange
    const both = { HELIUM_NITRITE_AUTH__CLIENT_ID: 'a', NITRITE_AUTH__CLIENT_ID: 'b', NITRITE_AUTH__SCOPES: 'x' };

    // Act
    const out = applyAuthEnv(cfg, both);

    // Assert
    out.clientId.should.equal('a');
    out.scopes!.should.equal('x'); // fallback still honoured
    (() => applyAuthEnv(cfg, { HELIUM_NITRITE_AUTH__TIMEOUT_SECONDS: 'abc' })).should.throw(/TIMEOUT_SECONDS/);
  });
});

describe('authNotConfigured (G13)', () => {
  const base = {
    tokenEndpoint: 'https://l.example.com/oidc/token',
    clientId: '',
    clientSecret: '',
    resource: 'https://api.example.com',
  };

  test('present-but-empty credentials in either spelling mean not configured; absent or filled do not', () => {
    // Arrange / Act / Assert
    authNotConfigured(base, {
      HELIUM_NITRITE_AUTH__CLIENT_ID: '',
      HELIUM_NITRITE_AUTH__CLIENT_SECRET: '',
    }).should.be.true();
    authNotConfigured(base, { NITRITE_AUTH__CLIENT_ID: '', NITRITE_AUTH__CLIENT_SECRET: '' }).should.be.true();
    authNotConfigured(base, {
      HELIUM_NITRITE_AUTH__CLIENT_ID: 'id',
      HELIUM_NITRITE_AUTH__CLIENT_SECRET: '',
    }).should.be.true();
    authNotConfigured(base, {}).should.be.false();
    authNotConfigured(base, {
      HELIUM_NITRITE_AUTH__CLIENT_ID: 'id',
      HELIUM_NITRITE_AUTH__CLIENT_SECRET: 's',
    }).should.be.false();
    authNotConfigured(
      { ...base, clientId: 'cfg', clientSecret: 'cfg' },
      { HELIUM_NITRITE_AUTH__CLIENT_ID: '' },
    ).should.be.false();
  });
});
