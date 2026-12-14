import type { PlainDate } from '../util/plain_date.ts';
import { program } from 'commander';
import type { Logger } from 'pino';
import { trace } from '@opentelemetry/api';
import type { RootConfig } from '../config/root.config.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Watcher } from '../lib/watcher.ts';
import type { Get } from '../lib/get.ts';
import { AsciiTable3 } from 'ascii-table3';
import type { Updater } from '../lib/updater.ts';
import type { Refunder } from '../lib/refunder.ts';
import type { Reverter } from '../lib/reverter.ts';
import type { Streamer, WatchEntry } from '../lib/streamer.ts';
import type { Authenticator } from '../lib/authenticator.ts';
import type { From, StreamSpec } from '../domain/interface.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import { EffectPolicy } from '../lib/effect_policy.ts';
import { destinationsFor, streamProxies, type EffectCommand } from '../lib/destinations.ts';
import type { JobOutcome } from '../lib/outcome.ts';

/** Thrown after `err()` has scheduled the (cleanup-routed) nonzero exit, to stop the command. */
class CliAbort extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliAbort';
  }
}

class Cli {
  constructor(
    private readonly logger: Logger,
    private readonly cfg: RootConfig,
    private readonly zincDate: ZincDate,
    private readonly watcher: Watcher,
    private readonly getter: Get,
    private readonly updater: Updater,
    private readonly refunder: Refunder,
    private readonly reverter: Reverter,
    private readonly streamer: Streamer,
    private readonly authenticator: Authenticator,
    private readonly lifecycle: Lifecycle,
  ) {}

  // Every error exit goes through cleanup (drain, Redis close, trace flush) with a nonzero code.
  err(message: string): never {
    this.logger.error(message);
    void this.lifecycle.exit(1);
    throw new CliAbort(message);
  }

  private requireEffects(
    action: string,
    command: EffectCommand,
    opts: { dryRun?: boolean; proxies?: readonly string[]; hasWebStreams?: boolean } = {},
  ): void {
    const destinations = destinationsFor(this.cfg, command, opts);
    const policy = new EffectPolicy(this.cfg.app.landscape, this.cfg.app.allowLocalEffects ?? false, destinations);
    const why = policy.denial(action);
    if (why != null) this.err(why);
  }

  private exitWith(o: JobOutcome): Promise<void> {
    if (!o.ok) this.logger.error({ reason: o.reason }, 'Command failed');
    return this.lifecycle.exit(o.ok ? 0 : 1);
  }

  // -d targets: array of {date, from}. The "what to poll".
  private parseTargets(raw: string): { d: PlainDate; from: From }[] {
    let source: unknown;
    try {
      source = JSON.parse(raw);
    } catch {
      this.err('Targets (-d) must be valid JSON');
    }
    if (!Array.isArray(source)) this.err('Targets (-d) must be a JSON array of {date, from}');
    return source.map((r, idx) => {
      if (typeof r !== 'object' || r == null) this.err(`Target #${idx} must be an object`);
      const o = r as Record<string, unknown>;
      if (typeof o.date !== 'string') this.err(`Target #${idx}: 'date' is required (dd-mm-yyyy)`);
      if (o.from !== 'JToW' && o.from !== 'WToJ') this.err(`Target #${idx}: 'from' must be 'JToW' or 'WToJ'`);
      const d = this.zincDate.tryFrom(o.date);
      if (d === undefined) this.err(`Target #${idx}: date must be a real dd-mm-yyyy date`);
      return { d, from: o.from };
    });
  }

  // -s settings: array of poll configs (no date/from). The "how to poll".
  private parseSettings(raw: string): StreamSpec[] {
    let source: unknown;
    try {
      source = JSON.parse(raw);
    } catch {
      this.err('Settings (-s) must be valid JSON');
    }
    if (!Array.isArray(source)) this.err('Settings (-s) must be a JSON array');
    return source.map((r, idx) => this.validateSetting(r, idx));
  }

  private validateSetting(r: unknown, idx: number): StreamSpec {
    if (typeof r !== 'object' || r == null) this.err(`Setting #${idx} must be an object`);
    const o = r as Record<string, unknown>;

    const mode = o.mode ?? 'web';
    if (mode !== 'web' && mode !== 'mobile') this.err(`Setting #${idx}: mode must be 'web' or 'mobile'`);
    const type = o.type ?? 'stateless';
    if (type !== 'stateless' && type !== 'held') this.err(`Setting #${idx}: type must be 'stateless' or 'held'`);
    const delay = o.delay ?? 1000;
    if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0)
      this.err(`Setting #${idx}: delay must be a non-negative number (milliseconds)`);
    if (o.proxy != null && typeof o.proxy !== 'string' && typeof o.proxy !== 'boolean')
      this.err(`Setting #${idx}: proxy must be a URL string, true (pool), or false/omitted (direct)`);
    if (o.token != null && typeof o.token !== 'string') this.err(`Setting #${idx}: token must be a string`);
    if (o.spoofIp != null && typeof o.spoofIp !== 'boolean') this.err(`Setting #${idx}: spoofIp must be a boolean`);
    if (mode === 'mobile' && (typeof o.token !== 'string' || o.token.length === 0))
      this.err(`Setting #${idx}: mobile settings require a 'token' (userData)`);

    return {
      mode,
      type,
      delay,
      proxy: o.proxy as string | boolean | undefined,
      token: o.token as string | undefined,
      spoofIp: o.spoofIp as boolean | undefined,
    };
  }

  async start(): Promise<void> {
    // never dump the whole config: it holds auth, cache and proxy secrets
    this.logger.debug(
      {
        landscape: this.cfg.app.landscape,
        platform: this.cfg.app.platform,
        service: this.cfg.app.service,
        module: this.cfg.app.module,
        version: this.cfg.app.version,
      },
      'Starting CLI',
    );
    const a = this.cfg.app;
    const tracer = trace.getTracer(`${a.platform}.${a.service}.${a.module}`);
    program.name('nitrite-helium').description('Nitrite Helium - Pollee Job').version('0.0.0');

    program
      .command('schedule')
      .description('Poll Schedules to update database on which schedules are available')
      .action(async () => {
        this.logger.info('Starting updating schedule');
        const outcome = await this.updater.Update();
        this.logger.info({ ok: outcome.ok }, 'Completed updating schedule');
        await this.exitWith(outcome);
      });

    program
      .command('wait')
      .description('Wait indefinitely')
      .action(async () => {
        while (!this.lifecycle.stopping) {
          await this.lifecycle.sleep(1000);
        }
        await this.lifecycle.exit(0);
      });

    program
      .command('refunder')
      .description('Initiate Refund Process')
      .action(async () => {
        this.requireEffects('refunder', 'refunder');
        await this.exitWith(await this.refunder.Refund());
      });

    program
      .command('reverter')
      .description('Initiate Reverting Process')
      .action(async () => {
        this.requireEffects('reverter', 'reverter');
        await this.exitWith(await this.reverter.Revert());
      });

    program
      .command('get <date> <from>')
      .description('Get schedule for a fixed day and direction')
      .action(async (date: string, from: string) => {
        if (date == null) this.err('Date is required');
        if (from == null) this.err('From is required');
        if (from !== 'JToW' && from !== 'WToJ') this.err("From must be either 'JToW' or 'WToJ'");

        const d = this.zincDate.tryFrom(date);
        if (d === undefined) this.err(`Date must be a real dd-mm-yyyy date, got ${date}`);
        const f = from as 'JToW' | 'WToJ';

        const got = await this.getter.Get(d, f);
        if (!got.ok) this.err(`Get failed: ${got.error.message}`);
        const out = got.value;

        this.logger.info({ length: out.length }, 'Length obtained');

        if (out.length > 0) {
          const table = new AsciiTable3().setAlignCenter(2).addRowMatrix(out);
          console.log(table.toString());
        } else {
          console.log('No data found');
        }
        await this.lifecycle.exit(0);
      });

    program
      .command('multi-watch')
      .description(
        'Poll targets × settings. -d targets [{date,from}], -s settings [{mode,type,delay,proxy,spoofIp,token}]',
      )
      .option('-d, --data <data>', 'JSON array of targets: [{date, from}]')
      .option('-s, --settings <settings>', 'JSON array of poll settings (cross-producted with targets)')
      .option('-i, --interval <interval>', 'Total run duration in seconds')
      .option('--dry-run', 'Log fetched schedules instead of publishing to redis')
      .action(
        async ({
          data,
          settings,
          interval,
          dryRun,
        }: {
          data: string;
          settings: string;
          interval: string;
          dryRun?: boolean;
        }) => {
          await tracer.startActiveSpan('multi-watch', async span => {
            if (data == null) this.err('Targets are required, -d \'[{"date":..,"from":..}]\'');
            if (settings == null) this.err('Settings are required, -s \'[{"mode":..}]\'');
            if (interval == null) this.err('Interval is required, -i <seconds>');

            const i = Number.parseInt(interval);
            if (Number.isNaN(i)) this.err('Interval must be a number');

            const targets = this.parseTargets(data);
            const specs = this.parseSettings(settings);
            if (targets.length === 0) this.err('No targets provided (-d)');
            if (specs.length === 0) this.err('No settings provided (-s)');
            // a mobile stream uses a live KTMB session token (the real account)
            if (specs.some(s => s.mode === 'mobile'))
              this.requireEffects('multi-watch with mobile streams', 'multi-watch-mobile', {
                dryRun: dryRun ?? false,
                proxies: streamProxies(this.cfg, specs),
                hasWebStreams: specs.some(s => s.mode === 'web'),
              });

            // commutative cross product: every target polled by every setting
            const entries: WatchEntry[] = targets.flatMap(t => specs.map(spec => ({ d: t.d, from: t.from, spec })));

            const now = Date.now();
            this.logger.info(
              {
                targets: targets.length,
                settings: specs.length,
                streams: entries.length,
                interval,
                dryRun: dryRun ?? false,
              },
              'Starting multi-watch',
            );
            await this.streamer.Run(entries, now, i * 1000, dryRun ?? false);
            span.end();
          });
          await this.lifecycle.exit(0);
        },
      );

    program
      .command('watch')
      .description('Start repeatedly poll and watch for changes for a fixed day and direction')
      .option('-d, --date <date>', 'Date to poll')
      .option('-f, --from <from>', "Direction to poll, either 'JToW' or 'WToJ'")
      .option('-i, --interval <interval>', 'Interval to poll in seconds, default 180')
      .action(async ({ date, from, interval }: { date: string; from: string; interval: string }) => {
        const outcome = await tracer.startActiveSpan('watch', async (span): Promise<JobOutcome> => {
          if (date == null) this.err('Date is required, -d <dd-mm-yyyy>');
          if (from == null) this.err('From is required, -f <JToW|WToJ>');
          if (interval == null) this.err('Interval is required, -i <seconds>');

          const d = this.zincDate.tryFrom(date);
          if (d === undefined) this.err(`Date must be a real dd-mm-yyyy date, got ${date}`);
          const i = Number.parseInt(interval);
          const f = from as 'JToW' | 'WToJ';

          if (Number.isNaN(i)) this.err('Interval must be a number');
          if (from !== 'JToW' && from !== 'WToJ') this.err("From must be either 'JToW' or 'WToJ'");
          const now = Date.now();
          this.logger.info({ date, from, interval }, 'Starting watch');
          const o = await this.watcher.Watch(d, now, i, f);
          span.end();
          return o;
        });
        await this.exitWith(outcome);
      });

    program
      .command('login')
      .description('Log in to KTMB mobile API and write the userData token to a file')
      .option('-e, --email <email>', 'KTMB account email')
      .option('-p, --password <password>', 'KTMB account password')
      .option('-o, --out <out>', 'Output token file, default ktmb.token')
      .option('--proxy <proxy>', 'Proxy to log in through')
      .action(
        async ({
          email,
          password,
          out,
          proxy,
        }: {
          email?: string;
          password?: string;
          out?: string;
          proxy?: string;
        }) => {
          this.requireEffects('login', 'login', { proxies: proxy ? [proxy] : [] });
          if (email == null) this.err('Email is required, -e <email>');
          if (password == null) this.err('Password is required, -p <password>');
          const outFile = out ?? 'ktmb.token';
          const login = await this.authenticator.Login(email, password, outFile, proxy).catch((e: unknown) => ({
            ok: false as const,
            error: { message: e instanceof Error ? e.message : String(e) },
          }));
          if (!login.ok) {
            const message = login.error.message;
            if (/multiple login/i.test(message)) {
              this.err(
                'Login failed: this account already has an active KTMB session (only one session per ' +
                  'account is allowed). Release the existing session (log it out, or use KTMB "Forget ' +
                  `Password" to reset) and then re-login — or use a different account. Detail: ${message}`,
              );
            }
            this.err(`Login failed: ${message}`);
          }
          await this.lifecycle.exit(0);
        },
      );

    await program.parseAsync(process.argv);
  }
}

export { Cli, CliAbort };
