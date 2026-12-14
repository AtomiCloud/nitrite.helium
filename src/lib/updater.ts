import type { PlainDate } from '../util/plain_date.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Checker } from './checker.ts';
import type { Logger } from 'pino';
import type { Populator } from './populator.ts';
import type { RetrieveResult } from './interfaces.ts';
import type { DependencyError, SchedulePort } from './ports.ts';
import type { ReleaseBoost } from './release_boost.ts';
import { done, failed, interrupted, type JobOutcome } from './outcome.ts';
import type { Lifecycle } from '../system/lifecycle.ts';

// Dates KTMB has newly opened: retrieved with trains, not open before.
const newlyReleased = (retrieved: RetrieveResult[], open: Set<string>, toZinc: (d: PlainDate) => string): string[] =>
  retrieved
    .filter(r => r.jToW.length > 0 || r.wToJ.length > 0)
    .map(r => toZinc(r.date))
    .filter(d => !open.has(d));

class Updater {
  constructor(
    private readonly schedules: SchedulePort,
    private readonly zincDate: ZincDate,
    private readonly checker: Checker,
    private readonly logger: Logger,
    private readonly populator: Populator,
    private readonly boost: ReleaseBoost,
    private readonly lifecycle?: Lifecycle,
  ) {}

  /** Returns a typed outcome: `ok` also for "nothing new"; `failed` when dependency work failed. */
  async Update(): Promise<JobOutcome> {
    const j = await this.schedules.Timings('JToW').serial();
    if (j[0] === 'ok' && this.lifecycle?.stopping) return interrupted;
    const w = j[0] === 'ok' ? await this.schedules.Timings('WToJ').serial() : j;
    if (j[0] === 'err' || w[0] === 'err') {
      const e = j[0] === 'err' ? j[1] : (w as ['err', DependencyError])[1];
      // keep the approved scheduled-release boost available while admission is still open
      return this.settle(this.fail(e), []);
    }
    if (this.lifecycle?.stopping) return interrupted;

    const check = await this.checker.Check(j[1], w[1]).serial();
    if (check[0] === 'err') return this.settle(this.fail(check[1]), []);
    if (this.lifecycle?.stopping) return interrupted;

    this.logger.info({ from: check[1].from, to: check[1].to, open: check[1].open.size }, 'Walking KTMB schedule');
    const walked = await this.populator.Retrieve(check[1].from, check[1].to);
    const retrieved = walked.rows;
    this.logger.info({ retrieved: retrieved.length }, 'Retrieved schedules');
    let problem: string | undefined;
    if (walked.failure) {
      this.logger.error({ reason: walked.failure.message }, 'The KTMB schedule walk stopped early');
      problem = walked.failure.message;
    }

    // Effect boundary 1: the bulk write. Not started once a stop is requested.
    if (this.lifecycle?.stopping) return problem != null ? failed(problem) : interrupted;

    let released: string[] = [];
    // Nothing new on KTMB (the usual 10-minute run): nothing to store. A usable prefix of a failed walk is stored.
    if (retrieved.length > 0) {
      const stored = await this.schedules
        .BulkUpdate(
          retrieved.map(r => ({
            date: this.zincDate.to(r.date),
            jToWExcluded: j[1].filter(t => !r.jToW.includes(t)),
            wToJExcluded: w[1].filter(t => !r.wToJ.includes(t)),
          })),
        )
        .serial();
      if (stored[0] === 'err') {
        // The one place this job maps a failure: log it (sanitized cause) and report it.
        this.logger.error({ kind: stored[1].kind, cause: stored[1].cause }, stored[1].message);
        problem ??= stored[1].message;
      } else {
        released = newlyReleased(retrieved, check[1].open, d => this.zincDate.to(d));
        this.logger.info({ released: released.length }, 'Successfully updated Zinc API on new schedules');
      }
    }

    return this.settle(problem != null ? failed(problem) : done, released);
  }

  /**
   * Effect boundary 2: the release-boost write (also carries configured scheduled-release windows). It is a
   * NEW effect, so it is admitted only while no stop is pending. If a stop skipped a boost for newly released
   * dates, that is reported as a failure (the dates are logged) instead of being silently dropped.
   */
  private async settle(outcome: JobOutcome, released: string[]): Promise<JobOutcome> {
    if (this.lifecycle?.stopping) {
      if (released.length === 0) return outcome;
      this.logger.warn({ released }, 'Stop requested: release boost not written for newly released dates');
      return failed('release boost not written because a stop was requested');
    }
    try {
      await this.boost.Add(released);
    } catch (e) {
      this.logger.error({ error: e }, 'Failed to write release boost');
      return outcome.ok ? failed('Failed to write release boost') : outcome;
    }
    return outcome;
  }

  private fail(e: DependencyError): JobOutcome {
    this.logger.error({ kind: e.kind, cause: e.cause }, e.message);
    return failed(e.message);
  }
}

export { Updater, newlyReleased };
