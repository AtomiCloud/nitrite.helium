import Redis, { type RedisOptions } from 'ioredis';
import type { RootConfig } from './config/root.config.ts';
import type { Auth } from './lib/interfaces.ts';
import { Api } from './lib/zinc/Api.ts';
import type { ApiConfig } from './lib/zinc/http-client.ts';
import type { ZincConfig } from './config/zinc.config.ts';
import { parseEndpoint } from './config/kv.config.ts';
import { LazyKv } from './lib/kv.ts';

const loadRedis = (config: RootConfig, canSend: () => boolean = () => true): Map<string, LazyKv> => {
  return new Map(
    [...config.kv.entries()].map(([k, v]) => {
      const ep = parseEndpoint(v.endpoints.get('0'));
      if (ep == null) throw new Error(`kv.${k}.endpoints.0 must be host:port`);
      const { host, port } = ep;
      if (v.enableAutoPipelining)
        throw new Error(`kv.${k}.enableAutoPipelining must be false: deferred pipelining defeats write admission`);

      const o: RedisOptions = {
        name: k,
        host,
        db: 0,
        port,
        autoResubscribe: v.autoResubscribe,
        commandTimeout: v.commandTimeout,
        connectTimeout: v.connectTimeout,
        // Never auto-pipeline: the driver defers dispatch (and can queue behind an earlier pipeline) after our
        // write-admission check, so a write could be transmitted after a stop. Each command is sent at once.
        enableAutoPipelining: false,
        keyPrefix: v.keyPrefix,
        readOnly: v.readOnly,
        // fail fast: no client retries, no offline queue (a dead Redis must never stall a poll loop)
        maxRetriesPerRequest: 0,
        enableOfflineQueue: false,
        retryStrategy: times => (times > 3 ? null : Math.min(times * 200, 1000)),
        password: v.password,
        // no connection until the first command (after the CLI effect-admission check)
        lazyConnect: true,
      };

      if (v.tls) o.tls = {};

      return [k, new LazyKv(new Redis(o), canSend)];
    }),
  );
};

const loadZinc = (config: ZincConfig, auth: Auth): Api => {
  const c = {
    baseUrl: `${config.scheme}://${config.domain}`,
    securityWorker: async () => {
      const token = await auth.Token();
      return {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };
    },
  } as ApiConfig;
  return new Api(c);
};

export { loadRedis, loadZinc };
