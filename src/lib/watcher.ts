import type { Logger } from 'pino';
import type { KeyValue } from './kv.ts';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { PlainDate } from '../util/plain_date.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import { toTiming } from './poller.ts';
import { done, failed, interrupted, type JobOutcome } from './outcome.ts';
import type { WatcherConfig } from '../config/watcher.config.ts';

class Watcher {
  constructor(
    private readonly config: WatcherConfig,
    private readonly logger: Logger,
    private readonly redis: KeyValue,
    private readonly builder: SearcherBuilder,
    private readonly zincDate: ZincDate,
    private readonly lifecycle: Lifecycle,
  ) {}

  async Watch(d: PlainDate, startTime: number, i: number, f: 'JToW' | 'WToJ'): Promise<JobOutcome> {
    const a = await this.builder.BuildStateless();
    const loopDuration = i * 1000;
    const key = `ktmb:schedule:${f}:${this.zincDate.to(d)}`;

    let failureCount = 0;
    let successes = 0;
    let lastReason: string | undefined;

    while (!this.lifecycle.stopping) {
      if (Date.now() - startTime >= loopDuration) {
        // A window with no successful poll+publish is a failed run, not an idle one
        // (an idle date still returns an empty schedule successfully).
        if (successes === 0) {
          this.logger.error({ reason: lastReason }, 'Watch window ended without a single successful poll');
          return failed(lastReason ?? 'no successful poll in the watch window');
        }
        this.logger.info({ successes }, 'Watch complete');
        return done;
      }

      let reason: string | undefined;
      const sch = await a.Search(f, d);
      // the publish is a new effect: not started once a stop was requested during the search
      if (this.lifecycle.stopping) break;
      if (sch.ok) {
        try {
          const sent = await this.redis.publish(key, JSON.stringify(toTiming(sch.value)));
          if (sent === null) break; // stop pending at the transport command
          failureCount = 0;
          successes++;
        } catch (e) {
          reason = `Failed to publish schedule (${e instanceof Error ? e.name : 'error'})`;
        }
      } else {
        reason = sch.error.message;
      }

      if (reason != null) {
        lastReason = reason;
        this.logger.error({ reason }, 'Failed to poll schedule');
        failureCount++;
        if (failureCount > 10) {
          this.logger.error('Failed to poll schedule too many times, exiting');
          return failed(reason);
        }
      }
      await this.lifecycle.sleep(this.config.delay * 1000);
    }
    this.logger.info('Watch interrupted');
    return interrupted;
  }
}

export { Watcher };
