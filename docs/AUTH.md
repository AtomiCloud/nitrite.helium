# helium authentication (Logto M2M)

helium calls **zinc** with a Logto access token from OAuth2 `client_credentials`
(`src/lib/auth.ts`, `LogtoAuth`). Descope and its access key are removed.

## Request

`POST <tokenEndpoint>` with `Authorization: Basic base64(clientId:clientSecret)`,
`application/x-www-form-urlencoded`, body `grant_type=client_credentials&resource=<resource>`

- `scope=<scopes>`. Local defaults: endpoint `http://localhost:3001/oidc/token`,
  resource `https://api.nitrite.local`, issuer `http://localhost:3001/oidc`. Scope defaults to `tin`: the Logto M2M role `tin` owns the zinc API permission `tin`, and the token customizer maps token scope `tin` to `roles:["tin"]`.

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
`NITRITE_AUTH__TOKEN_ENDPOINT`, `__CLIENT_ID`, `__CLIENT_SECRET`, `__RESOURCE`, `__SCOPES`
(space-separated, default `tin`), `__TIMEOUT_SECONDS`.

Local run: map zinc seed `.env` `LOGTO_HELIUM_CLIENT_ID` / `LOGTO_HELIUM_CLIENT_SECRET` to
`NITRITE_AUTH__CLIENT_ID` / `NITRITE_AUTH__CLIENT_SECRET`. Never commit them.
Regenerate config schemas with `pls generate:config:schema` (then copy to both chart `app/` dirs).

## Deployment wiring

`infra/cron_chart` renders optional `secretKeyRef` env for all six `NITRITE_AUTH__*` variables
(values `logtoAuth.{enabled,secretName,keys}`; the pod env keeps the `NITRITE_AUTH__*` names the app reads).
`infra/root_chart` declares one ExternalSecret per folder against the platform SecretStore (Carbon renders it;
this chart no longer provisions a store): `/helium` becomes Secret `helium` with keys `HELIUM_<KEY>`, and each
enabled job folder `/helium/<module>` becomes Secret `helium-<module>` with keys `HELIUM_<MODULE>_<KEY>`.
So the Logto keys are stored in Infisical as `/helium/NITRITE_AUTH__CLIENT_ID` and materialize as
`HELIUM_NITRITE_AUTH__CLIENT_ID`. Job-folder keys the app needs under another name are mapped with the
cron chart's `secretEnv` (`ENV_NAME: {secret, key}`). The tin poller creates helium Jobs with the same refs
(`poller.pollee.authSecretRef`), so its key names must be the prefixed ones too.
Nothing secret is written to the chart.

### Local fixture secrets

`values.lapras.yaml` sets `secrets.enabled: false` (no platform store on the local k3d cluster). Create the
Secret out of band from a gitignored env file, using the prefixed key names:

```bash
kubectl -n <ns> create secret generic helium --from-env-file=.env.local-helium   # HELIUM_NITRITE_AUTH__CLIENT_ID=...
```

## Live check (local only)

```bash
LOGTO_SEED_ENV=<zinc>/infra/local/logto/.env ZINC_URL=http://localhost:9002 bun scripts/live/logto-live.ts
```

Uses the real `LogtoAuth`: roles `[tin]`, no token → 401, helium provider → 200 on `GET /api/v1.0/booking/refund`,
plain user → 403. Never runs pollers or touches KTMB.
