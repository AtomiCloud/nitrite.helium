import type { PlainDate } from '../util/plain_date.ts';
import type { Logger } from 'pino';
import type { KeyValue } from './kv.ts';
import type { From, IScheduleSearcher } from '../domain/interface.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Lifecycle } from '../system/lifecycle.ts';

// departure_time -> available seats. A duplicate departure keeps the later row (same as the previous loop).
const toTiming = (schedule: readonly { departure_time: string; available_seats: number }[]): Record<string, number> =>
  Object.fromEntries(schedule.map(s => [s.departure_time, s.available_seats] as const));

/**
 * Runs a single stream: repeatedly polls one searcher against a fixed
 * date+direction, publishing availability to redis, until the run duration
 * elapses. Pacing is the stream's own `delayMs`. Injected dependencies keep it
 * unit-testable with a mock searcher and redis.
 */
class Poller {
  constructor(
    private readonly logger: Logger,
    private readonly redis: KeyValue,
    private readonly zincDate: ZincDate,
    private readonly lifecycle: Lifecycle,
  ) {}

  async Poll(
    searcher: IScheduleSearcher,
    label: string,
    d: PlainDate,
    from: From,
    startTime: number,
    durationMs: number,
    delayMs: number,
    // When true, log the fetched schedule instead of publishing to redis.
    // Useful for local testing where `live` redis is unreachable.
    dryRun = false,
  ): Promise<{ polls: number; fails: number }> {
    const od = this.zincDate.to(d);
    const key = `ktmb:schedule:${from}:${od}`;

    let failureCount = 0;
    let polls = 0;
    let fails = 0;

    while (!this.lifecycle.stopping) {
      const elapsed = Date.now() - startTime;
      if (elapsed >= durationMs) break;

      const res = await searcher.Search(from, d);
      // the publish is a new effect: not started once a stop was requested during the search
      if (this.lifecycle.stopping) break;
      if (res.ok) {
        const timing = toTiming(res.value);
        polls++;
        failureCount = 0;

        // dry-run: surface the schedule (testing). Production: just publish —
        // per-poll logging is expensive at high poll rates.
        if (dryRun) {
          this.logger.info({ label, key, timing }, 'Polled schedule (dry-run)');
        } else {
          try {
            const sent = await this.redis.publish(key, JSON.stringify(timing));
            // not sent: a stop was pending when the command was about to start (after the connection wait)
            if (sent === null) break;
          } catch (e) {
            this.logger.warn({ err: e, label, key }, 'Failed to publish schedule to redis');
          }
        }
      } else {
        this.logger.error({ label, message: res.error.message }, 'Failed to poll schedule');
        failureCount++;
        fails++;
        if (failureCount > 10) {
          this.logger.error({ label }, 'Failed to poll schedule too many times, stopping poller');
          break;
        }
      }

      await this.lifecycle.sleep(delayMs);
    }

    this.logger.info({ label, polls, fails }, 'Poller complete');
    return { polls, fails };
  }
}

export { Poller, toTiming };
