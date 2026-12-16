import 'reflect-metadata';
import { Cli, CliAbort } from './cli/cli.ts';
import pinoCaller from 'pino-caller';

import { RootConfig } from './config/root.config';
import { ConfigLoader } from './system/loader.ts';
import { OtelService } from './system/tracing.ts';
import { SearcherBuilder } from './domain/searcher/builder.ts';
import { SearchCore } from './domain/search_core.ts';
import { MobileSearchCore } from './domain/mobile_search_core.ts';
import { ZincDate } from './util/zinc_date.ts';
import { Get } from './lib/get.ts';
import { Watcher } from './lib/watcher.ts';
import { Poller } from './lib/poller.ts';
import { Streamer } from './lib/streamer.ts';
import { Authenticator } from './lib/authenticator.ts';
import { loadRedis, loadZinc } from './constructors.ts';
import { LogtoAuth } from './lib/auth.ts';
import { applyAuthEnv, authNotConfigured } from './config/auth/logto.config.ts';
import type { Auth } from './lib/interfaces.ts';
import { DetailFactory } from './errors/error_utility.ts';
import { Utility } from './utility.ts';
import { ZincAdapter } from './lib/zinc_adapter.ts';
import { Checker } from './lib/checker.ts';
import { Updater } from './lib/updater.ts';
import { Populator } from './lib/populator.ts';
import { Refunder } from './lib/refunder.ts';
import { Reverter } from './lib/reverter.ts';
import { ReleaseBoost } from './lib/release_boost.ts';
import { Lifecycle } from './system/lifecycle.ts';
import { ReadyFile } from './system/ready_file.ts';

// start up that cannot use DI
const landscape = process.env.LANDSCAPE;
const paths = ['config/app/config.yaml'];
const delimiter = '__' as const;
const prefix = 'ATOMI_' as const;
if (landscape) paths.push(`config/app/${landscape}.config.yaml`);
const configLoader = new ConfigLoader(prefix, delimiter, paths, RootConfig);
const cfg = await configLoader.load();

const lifecycle = new Lifecycle();
const otel = new OtelService(cfg);
const baseLogger = await otel.start();
const logger = pinoCaller(baseLogger);
// The entry point owns shutdown: stop new work, bounded drain, close Redis, flush traces, exit.
lifecycle.onClose('telemetry', () => otel.shutdown());
lifecycle.install();
// Logto not provisioned yet (empty client credentials in the env): skip cleanly, once, before any dependency starts.
if (authNotConfigured(cfg.auth.logto)) {
  logger.info('auth not configured, skipping');
  await lifecycle.exit(0);
}
// Start DI. Validate the FINAL Logto binding first (it throws on a bad binding), so a failed start never
// opens a Redis connection or publishes readiness.
const auth: Auth = new LogtoAuth(applyAuthEnv(cfg.auth.logto));
const kv = loadRedis(cfg, () => !lifecycle.stopping);
for (const [name, client] of kv) lifecycle.onClose(`redis:${name}`, () => client.close());
const zincDate = new ZincDate();
const searchCore = new SearchCore(cfg.app.searcher, logger);
const mobileSearchCore = new MobileSearchCore(cfg.app.searcher, logger);
const searchBuilder = new SearcherBuilder(searchCore, mobileSearchCore);
const detailFactory = new DetailFactory(cfg.errorPortal, cfg.app);
const utility = new Utility(detailFactory);

const watcher = new Watcher(cfg.app.watcher, logger, kv.get('live')!, searchBuilder, zincDate, lifecycle);
const poller = new Poller(logger, kv.get('live')!, zincDate, lifecycle);
const streamer = new Streamer(logger, searchBuilder, poller, zincDate);
const authenticator = new Authenticator(logger, mobileSearchCore);
const getter = new Get(searchBuilder);
const zinc = new ZincAdapter(loadZinc(cfg.zinc, auth), utility);
const checker = new Checker(zinc, zincDate);
const populator = new Populator(cfg.app.populator, logger, searchBuilder, zincDate, lifecycle);
const releaseBoost = new ReleaseBoost(
  kv.get('live')!,
  logger,
  cfg.app.populator.boostHours,
  cfg.app.populator.releases ?? [],
  undefined,
  () => !lifecycle.stopping,
);
const updater = new Updater(zinc, zincDate, checker, logger, populator, releaseBoost, lifecycle);

const refunder = new Refunder(logger, zinc, lifecycle);
const reverter = new Reverter(logger, zinc, lifecycle);

const cli = new Cli(
  logger,
  cfg,
  zincDate,
  watcher,
  getter,
  updater,
  refunder,
  reverter,
  streamer,
  authenticator,
  lifecycle,
);

// Ready only once every dependency above constructed and validated; unready the moment a stop begins.
const ready = new ReadyFile(process.env.HELIUM_READY_FILE);
lifecycle.onStop(() => ready.clear());
lifecycle.onClose('ready-file', async () => ready.clear());
ready.mark();

// tracked so a SIGTERM drains the running command (bounded) before Redis closes and traces flush.
// Any escaped failure still exits nonzero through cleanup.
await lifecycle.track(
  cli.start().catch(async (e: unknown) => {
    if (!(e instanceof CliAbort)) logger.error({ err: e }, 'Unhandled command failure');
    await lifecycle.exit(1);
  }),
);
