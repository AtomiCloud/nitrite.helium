import Redis, { type RedisOptions } from 'ioredis';
import type { RootConfig } from './config/root.config.ts';
import type { Auth } from './lib/interfaces.ts';
import { Api } from './lib/zinc/Api.ts';
import type { ApiConfig } from './lib/zinc/http-client.ts';
import type { ZincConfig } from './config/zinc.config.ts';

const loadRedis = (config: RootConfig): Map<string, Redis> => {
  return new Map(
    [...config.kv.entries()].map(([k, v]) => {
      const endpoint = v.endpoints.get('0');
      const [host, port] = endpoint?.split(':') as [string, string];

      const o: RedisOptions = {
        name: k,
        host,
        db: 0,
        port: Number.parseInt(port),
        autoResubscribe: v.autoResubscribe,
        commandTimeout: v.commandTimeout,
        connectTimeout: v.connectTimeout,
        enableAutoPipelining: v.enableAutoPipelining,
        keyPrefix: v.keyPrefix,
        readOnly: v.readOnly,
        // fail fast: no client retries, no offline queue (a dead Redis must never stall a poll loop)
        maxRetriesPerRequest: 0,
        enableOfflineQueue: false,
        retryStrategy: times => (times > 3 ? null : Math.min(times * 200, 1000)),
        password: v.password,
      };

      if (v.tls) o.tls = {};

      const redis = new Redis(o);
      return [k, redis];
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
