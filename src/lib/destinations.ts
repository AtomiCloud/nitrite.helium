import type { RootConfig } from '../config/root.config.ts';
import { applyAuthEnv } from '../config/auth/logto.config.ts';
import { KTMB_API_URL, KTMB_APP_URL } from '../domain/mobile_search_core.ts';
import { KTMB_WEB_ORIGIN } from '../domain/search_core.ts';

type EffectCommand = 'refunder' | 'reverter' | 'login' | 'multi-watch-mobile';

/**
 * The destinations each effectful command really reaches, from the FINAL composed config
 * (including the NITRITE_AUTH__* env overlay for the Logto token endpoint). Fed to `EffectPolicy`.
 */
const destinationsFor = (
  cfg: RootConfig,
  command: EffectCommand,
  opts: {
    dryRun?: boolean;
    env?: Record<string, string | undefined>;
    /** Proxies the transport would really use (login --proxy, a stream's explicit or pooled proxy). */
    proxies?: readonly string[];
    /** The run also has web (HTML) streams, whose upstream origin is hard-coded (KTMB_WEB_ORIGIN). */
    hasWebStreams?: boolean;
  } = {},
): string[] => {
  const zinc = `${cfg.zinc.scheme}://${cfg.zinc.domain}`;
  const logto = applyAuthEnv(cfg.auth.logto, opts.env ?? process.env).tokenEndpoint;
  const redis = cfg.kv.get('live')?.endpoints.get('0') ?? '';
  const ktmbApi = cfg.app.searcher.apiUrl ?? KTMB_API_URL;
  const ktmbApp = cfg.app.searcher.appUrl ?? KTMB_APP_URL;
  const proxies = [...(opts.proxies ?? [])];
  // not configurable: in fixture-only mode a web stream is refused because its origin is the real KTMB web host
  const web = opts.hasWebStreams ? [KTMB_WEB_ORIGIN] : [];
  switch (command) {
    case 'refunder':
    case 'reverter':
      return [zinc, logto];
    case 'login':
      return [ktmbApp, ...proxies];
    case 'multi-watch-mobile':
      // non-dry runs also publish schedule events to Redis
      return opts.dryRun ? [ktmbApi, ...web, ...proxies] : [ktmbApi, ...web, redis, ...proxies];
  }
};

/**
 * The proxies the streams of a mobile-admitted multi-watch would use (every stream of the cross-product, web or mobile), resolved exactly as the searcher builder does:
 * an explicit string proxy, or (`proxy: true`) every entry of the configured `;`-separated pool.
 */
const streamProxies = (cfg: RootConfig, specs: readonly { proxy?: string | boolean }[]): string[] =>
  specs.flatMap(s =>
    typeof s.proxy === 'string'
      ? [s.proxy]
      : s.proxy === true
        ? (cfg.app.searcher.proxy ?? '').split(';').filter(p => p.length > 0)
        : [],
  );

export { destinationsFor, streamProxies };
export type { EffectCommand };
