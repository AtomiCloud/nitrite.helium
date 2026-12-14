import type { Logger } from 'pino';
import type Redis from 'ioredis';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import { toTiming } from './poller.ts';
import { done, failed, interrupted, type JobOutcome } from './outcome.ts';
import type { WatcherConfig } from '../config/watcher.config.ts';

class Watcher {
  constructor(
    private readonly config: WatcherConfig,
    private readonly logger: Logger,
    private readonly redis: Redis,
    private readonly builder: SearcherBuilder,
    private readonly zincDate: ZincDate,
    private readonly lifecycle: Lifecycle,
  ) {}

  async Watch(d: Date, startTime: number, i: number, f: 'JToW' | 'WToJ'): Promise<JobOutcome> {
    const a = await this.builder.BuildStateless();
    const loopDuration = i * 1000;
    const od = this.zincDate.to(d);
    const key = `ktmb:schedule:${f}:${od}`;

    let failureCount = 0;

    while (!this.lifecycle.stopping) {
      if (Date.now() - startTime >= loopDuration) {
        this.logger.info('Watch complete');
        return done;
      }

      let reason: string | undefined;
      const sch = await a.Search(f, d);
      if (sch.ok) {
        try {
          await this.redis.publish(key, JSON.stringify(toTiming(sch.value)));
          failureCount = 0;
        } catch (e) {
          reason = `Failed to publish schedule (${e instanceof Error ? e.name : 'error'})`;
        }
      } else {
        reason = sch.error.message;
      }

      if (reason != null) {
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
