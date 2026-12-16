#!/usr/bin/env bun
// SAFE live check of helium's real LogtoAuth provider against a LOCAL Logto + zinc.
// Never starts pollers, never talks to KTMB. Prints statuses only (no tokens/secrets).
//
//   LOGTO_SEED_ENV=/path/to/zinc/infra/local/logto/.env \
//   ZINC_URL=http://localhost:9002 bun scripts/live/logto-live.ts
//
// Proves: provider attaches a Bearer token; role "tin" -> 200 on an AdminOrTin
// endpoint; a plain user token -> 403; no token -> 401.
import { readFileSync } from 'node:fs';
import { LogtoAuth } from '../../src/lib/auth.ts';

const seed = process.env.LOGTO_SEED_ENV;
if (!seed) throw new Error('set LOGTO_SEED_ENV to the local seed .env');
const env: Record<string, string> = {};
for (const l of readFileSync(seed, 'utf8').split('\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2];
}
const logto = `http://localhost:${env.LOGTO_PORT ?? '3001'}`;
const admin = `http://localhost:${env.LOGTO_ADMIN_PORT ?? '3002'}`;
const zinc = process.env.ZINC_URL ?? 'http://localhost:9002';
const resource = env.LOGTO_API_RESOURCE ?? 'https://api.nitrite.local';
const path = '/api/v1.0/booking/refund'; // GET, policy AdminOrTin, read-only

let fail = 0;
const check = (n: string, ok: boolean, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`);
  if (!ok) fail++;
};

// the real provider, wired exactly as zinc client's securityWorker does
const auth = new LogtoAuth({
  tokenEndpoint: `${logto}/oidc/token`,
  clientId: env.LOGTO_HELIUM_CLIENT_ID,
  clientSecret: env.LOGTO_HELIUM_CLIENT_SECRET,
  resource,
  scopes: '',
  timeoutSeconds: 10,
});
const t1 = await auth.Token();
const t2 = await auth.Token();
check('provider caches token', t1 === t2);
const claims = JSON.parse(Buffer.from(t1.split('.')[1], 'base64url').toString());
check('token roles=[tin], aud=resource', JSON.stringify(claims.roles) === '["tin"]' && claims.aud === resource);

const get = (tok?: string) =>
  fetch(zinc + path, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} }).then(r => r.status);
check('no token -> 401', (await get()) === 401);
check('helium provider token -> 200', (await get(t1)) === 200);

// plain user (no admin/tin role) via management subject-token + token-exchange (as zinc verify.ts)
const form = async (url: string, id: string, sec: string, body: Record<string, string>) => {
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${Buffer.from(`${id}:${sec}`).toString('base64')}`,
    },
    body: new URLSearchParams(body),
  });
  return (await r.json()) as Record<string, string>;
};
const mt = await form(`${admin}/oidc/token`, env.LOGTO_MGMT_ID, env.LOGTO_MGMT_SECRET, {
  grant_type: 'client_credentials',
  resource: 'https://default.logto.app/api',
  scope: 'all',
});
const st = await fetch(`${logto}/api/subject-tokens`, {
  method: 'POST',
  headers: { authorization: `Bearer ${mt.access_token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ userId: env.LOGTO_TEST_USER_ID }),
}).then(r => r.json() as Promise<{ subjectToken: string }>);
const ut = await form(`${logto}/oidc/token`, env.LOGTO_WEB_APP_ID, env.LOGTO_WEB_APP_SECRET, {
  grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
  subject_token: st.subjectToken,
  subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
  resource,
});
check('plain user token -> 403', (await get(ut.access_token)) === 403);

console.log(fail ? `FAILED ${fail}` : 'ALL PASS');
process.exit(fail ? 1 : 0);
