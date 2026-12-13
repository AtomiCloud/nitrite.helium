import { describe, expect, test } from 'bun:test';
import { LogtoAuth } from './auth.ts';
import { applyAuthEnv, type LogtoConfig } from '../config/auth/logto.config.ts';

const SECRET = 's3cr3t-value';
const cfg: LogtoConfig = {
  tokenEndpoint: 'http://localhost:3001/oidc/token',
  clientId: 'cid',
  clientSecret: SECRET,
  resource: 'https://api.snatcherseal.local',
  scopes: 'tin',
  timeoutSeconds: 2,
};

const ok = (token: string, ttl = 3600) =>
  new Response(JSON.stringify({ access_token: token, token_type: 'Bearer', expires_in: ttl }), { status: 200 });

describe('LogtoAuth', () => {
  test('sends client_credentials with Basic auth, resource and scope', async () => {
    let url = '';
    let init: RequestInit = {};
    const a = new LogtoAuth(cfg, async (u, i) => {
      url = u;
      init = i;
      return ok('tok1');
    });
    expect(await a.Token()).toBe('tok1');
    expect(url).toBe(cfg.tokenEndpoint);
    expect(init.method).toBe('POST');
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe(`Basic ${Buffer.from(`cid:${SECRET}`).toString('base64')}`);
    expect(h['Content-Type']).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(init.body as string);
    expect(body.get('grant_type')).toBe('client_credentials');
    expect(body.get('resource')).toBe('https://api.snatcherseal.local');
    expect(body.get('scope')).toBe('tin');
    expect(body.get('client_secret')).toBeNull();
    expect(init.signal).toBeDefined();
  });

  test('omits empty resource and defaults scope to tin', async () => {
    let body = new URLSearchParams();
    const a = new LogtoAuth({ ...cfg, resource: '', scopes: '' }, async (_u, i) => {
      body = new URLSearchParams(i.body as string);
      return ok('t');
    });
    await a.Token();
    expect(body.has('resource')).toBe(false);
    expect(body.get('scope')).toBe('tin');
  });

  test('caches until skew before expiry then refreshes', async () => {
    let n = 0;
    let now = 1_000_000;
    const a = new LogtoAuth(
      cfg,
      async () => ok(`tok${++n}`, 100),
      () => now,
    );
    expect(await a.Token()).toBe('tok1');
    expect(await a.Token()).toBe('tok1');
    expect(n).toBe(1);
    now += 75_000; // inside 30s skew of 100s expiry
    expect(await a.Token()).toBe('tok2');
    expect(n).toBe(2);
  });

  test('concurrent callers share one request', async () => {
    let n = 0;
    const a = new LogtoAuth(cfg, async () => {
      n++;
      await new Promise(r => setTimeout(r, 30));
      return ok('tok');
    });
    const r = await Promise.all(Array.from({ length: 25 }, () => a.Token()));
    expect(new Set(r)).toEqual(new Set(['tok']));
    expect(n).toBe(1);
  });

  test('failure is not cached and recovers', async () => {
    let n = 0;
    const a = new LogtoAuth(cfg, async () => (++n === 1 ? new Response('', { status: 503 }) : ok('ok')));
    await expect(a.Token()).rejects.toThrow('status 503');
    expect(await a.Token()).toBe('ok');
  });

  const bad: Record<string, () => Response> = {
    '401 json': () => new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 }),
    '500 html echoing secret': () => new Response(`<html>${SECRET}</html>`, { status: 500 }),
    'bad json': () => new Response('nope', { status: 200 }),
    'no token': () => new Response(JSON.stringify({ token_type: 'Bearer', expires_in: 5 }), { status: 200 }),
    'no expiry': () => new Response(JSON.stringify({ access_token: 't', token_type: 'Bearer' }), { status: 200 }),
    'wrong type': () =>
      new Response(JSON.stringify({ access_token: 't', token_type: 'mac', expires_in: 5 }), { status: 200 }),
  };
  for (const [name, mk] of Object.entries(bad)) {
    test(`error never leaks secret: ${name}`, async () => {
      const a = new LogtoAuth(cfg, async () => mk());
      const e = await a.Token().then(
        () => undefined,
        (x: Error) => x,
      );
      expect(e).toBeDefined();
      expect(e!.message).not.toContain(SECRET);
    });
  }

  test('network error / timeout is sanitized', async () => {
    const a = new LogtoAuth({ ...cfg, timeoutSeconds: 0.05 }, (u, i) => {
      return new Promise((_res, rej) => {
        i.signal!.addEventListener('abort', () => rej(new Error(`boom ${u} ${SECRET}`)));
      });
    });
    const e = await a.Token().then(
      () => undefined,
      (x: Error) => x,
    );
    expect(e).toBeDefined();
    expect(e!.message).not.toContain(SECRET);
    expect(e!.message).not.toContain('localhost');
  });

  test('requires endpoint and credentials', () => {
    expect(() => new LogtoAuth({ ...cfg, tokenEndpoint: '' })).toThrow();
    expect(() => new LogtoAuth({ ...cfg, clientSecret: '' })).toThrow();
    expect(() => new LogtoAuth({ ...cfg, clientId: '' })).toThrow();
  });
});

describe('applyAuthEnv', () => {
  test('overlays SNATCHERSEAL_AUTH__* and ignores empties', () => {
    const out = applyAuthEnv(cfg, {
      SNATCHERSEAL_AUTH__CLIENT_ID: 'x',
      SNATCHERSEAL_AUTH__CLIENT_SECRET: 'y',
      SNATCHERSEAL_AUTH__TOKEN_ENDPOINT: '',
      SNATCHERSEAL_AUTH__TIMEOUT_SECONDS: '7',
      SNATCHERSEAL_AUTH__SCOPES: 'a b',
    });
    expect(out.clientId).toBe('x');
    expect(out.clientSecret).toBe('y');
    expect(out.tokenEndpoint).toBe(cfg.tokenEndpoint);
    expect(out.timeoutSeconds).toBe(7);
    expect(out.scopes).toBe('a b');
  });
});

describe('LogtoAuth scopes', () => {
  test('sends scope only when configured', async () => {
    let body = new URLSearchParams();
    const a = new LogtoAuth({ ...cfg, scopes: ' read:x write:y ' }, async (_u, i) => {
      body = new URLSearchParams(i.body as string);
      return ok('t');
    });
    await a.Token();
    expect(body.get('scope')).toBe('read:x write:y');
  });
});

describe('LogtoAuth response-reflects-secret and timing', () => {
  const errOf = async (a: LogtoAuth) =>
    a.Token().then(
      () => undefined,
      (x: Error) => x,
    );

  test('secret in OAuth error / error_description / token_type is never surfaced', async () => {
    for (const mk of [
      () => new Response(JSON.stringify({ error: SECRET, error_description: SECRET }), { status: 400 }),
      () => new Response(JSON.stringify({ error: 'invalid_client', error_description: SECRET }), { status: 401 }),
      () => new Response(JSON.stringify({ access_token: 't', token_type: SECRET, expires_in: 60 }), { status: 200 }),
    ]) {
      const e = await errOf(new LogtoAuth(cfg, async () => mk()));
      expect(e).toBeDefined();
      expect(e!.message).not.toContain(SECRET);
    }
  });

  test('allowlisted OAuth error code is kept, unknown dropped', async () => {
    const e1 = await errOf(
      new LogtoAuth(cfg, async () => new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 })),
    );
    expect(e1!.message).toBe('logto token endpoint returned status 401 (invalid_client)');
    const e2 = await errOf(
      new LogtoAuth(cfg, async () => new Response(JSON.stringify({ error: 'weird' }), { status: 400 })),
    );
    expect(e2!.message).toBe('logto token endpoint returned status 400');
  });

  test('body read failure is a sanitized request error, not a validation error', async () => {
    const a = new LogtoAuth(cfg, async () => {
      const r = new Response('x');
      (r as any).text = () => Promise.reject(new Error(`reset ${SECRET}`));
      return r;
    });
    const e = await errOf(a);
    expect(e!.message).toContain('logto token request failed');
    expect(e!.message).not.toContain(SECRET);
    expect(e!.message).not.toContain('no access_token');
  });

  test('expiry is measured from request start, not response arrival', async () => {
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
    await a.Token();
    now += 1_000; // t=46s: start-based expiry is 60-30=30s => already stale
    expect(await a.Token()).toBe('tok2');
  });
});
