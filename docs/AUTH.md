# helium authentication (Logto M2M)

helium calls **zinc** with a Logto access token from OAuth2 `client_credentials`
(`src/lib/auth.ts`, `LogtoAuth`). Descope and its access key are removed.

## Request

`POST <tokenEndpoint>` with `Authorization: Basic base64(clientId:clientSecret)`,
`application/x-www-form-urlencoded`, body `grant_type=client_credentials&resource=<resource>`

- `scope=<scopes>`. Local defaults: endpoint `http://localhost:3001/oidc/token`,
  resource `https://api.snatcherseal.local`, issuer `http://localhost:3001/oidc`. Scope defaults to `tin`: the Logto M2M role `tin` owns the zinc API permission `tin`, and the token customizer maps token scope `tin` to `roles:["tin"]`.

## Behaviour

- Token cached until 30s before `expires_in`; concurrent callers share one request; failures are not cached.
- Timeout `timeoutSeconds` (default 10) via `AbortController`.
- Errors contain only status / OAuth `error` code, never the secret, token or body.

## Authorization in zinc

zinc reads the `roles` array of the access token (no scope→role mapping). The helium M2M app needs
role **`tin`** (custom token claims); admin is not required. zinc endpoints helium uses:

| call                                                                         | policy                 |
| ---------------------------------------------------------------------------- | ---------------------- |
| `GET schedule/latest`, `PUT schedule/bulk`                                   | `AdminOrTin`           |
| `GET booking/refund`, `POST booking/refund/{id}`, `POST booking/revert/{id}` | `AdminOrTin`           |
| `GET booking/{id}`                                                           | any authenticated user |
| `GET timing/{direction}`, `GET schedule/range/{from}/{to}`                   | anonymous              |

## Configuration

File keys `auth.logto.{tokenEndpoint,clientId,clientSecret,resource,scopes,timeoutSeconds}`
(also `ATOMI_AUTH__LOGTO__*`). Shared env overlay wins (identical in tin):
`SNATCHERSEAL_AUTH__TOKEN_ENDPOINT`, `__CLIENT_ID`, `__CLIENT_SECRET`, `__RESOURCE`, `__SCOPES`
(space-separated, default `tin`), `__TIMEOUT_SECONDS`.

Local run: map zinc seed `.env` `LOGTO_HELIUM_CLIENT_ID` / `LOGTO_HELIUM_CLIENT_SECRET` to
`SNATCHERSEAL_AUTH__CLIENT_ID` / `SNATCHERSEAL_AUTH__CLIENT_SECRET`. Never commit them.
Regenerate config schemas with `pls generate:config:schema` (then copy to both chart `app/` dirs).

## Deployment wiring

`infra/cron_chart` renders optional `secretKeyRef` env for all six `SNATCHERSEAL_AUTH__*` variables
(values `logtoAuth.{enabled,secretName,keys}`; secret defaults to `envFromSecret`, the ExternalSecret-synced
helium secret). The tin poller creates helium Jobs with the same refs (`poller.pollee.authSecretRef`).
Required secret keys: `SNATCHERSEAL_AUTH__CLIENT_ID`, `SNATCHERSEAL_AUTH__CLIENT_SECRET`. Nothing secret
is written to the chart.

## Live check (local only)

```bash
LOGTO_SEED_ENV=<zinc>/infra/local/logto/.env ZINC_URL=http://localhost:9002 bun scripts/live/logto-live.ts
```

Uses the real `LogtoAuth`: roles `[tin]`, no token → 401, helium provider → 200 on `GET /api/v1.0/booking/refund`,
plain user → 403. Never runs pollers or touches KTMB.
