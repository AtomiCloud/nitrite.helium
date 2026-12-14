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

    // Effect order: boost FIRST, then the bulk write. The newly released dates are computed from the walk and
    // the previously open set (pure), so nothing has to be persisted between the two effects: if a stop lands
    // after the boost, the bulk write is simply not started, the next run re-discovers the same dates as
    // unreleased and re-boosts them (idempotent merge). The reverse order could commit the dates and lose the
    // boost for good (the checker would then read them as already open).
    const released = newlyReleased(retrieved, check[1].open, d => this.zincDate.to(d));
    const stopped = () => this.lifecycle?.stopping === true;
    // Effect boundary 1: the release-boost write. Not started once a stop is pending.
    if (stopped()) return problem != null ? failed(problem) : interrupted;
    const boosted = await this.writeBoost(released);
    if (boosted === 'failed') problem ??= 'Failed to write release boost';
    // Effect boundary 2: the bulk write. Not started once a stop is pending (incl. one that arrived during the boost).
    if (boosted === 'skipped' || stopped()) return problem != null ? failed(problem) : interrupted;

    // Nothing new on KTMB (the usual 10-minute run): nothing to store. A usable prefix of a failed walk is stored.
    // If the boost write failed, the newly released dates are NOT committed: the checker would read a committed date
    // as already open and never boost it. Left unstored, the next run re-discovers and re-boosts them (eligible until acked).
    const rows = boosted === 'failed' ? retrieved.filter(r => !released.includes(this.zincDate.to(r.date))) : retrieved;
    if (rows.length > 0) {
      const stored = await this.schedules
        .BulkUpdate(
          rows.map(r => ({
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
        this.logger.info({ released: released.length }, 'Successfully updated Zinc API on new schedules');
      }
    }

    return problem != null ? failed(problem) : done;
  }

  private async writeBoost(released: string[]): Promise<'written' | 'skipped' | 'failed'> {
    try {
      return (await this.boost.Add(released)) ? 'written' : 'skipped';
    } catch (e) {
      this.logger.error({ error: e }, 'Failed to write release boost');
      return 'failed';
    }
  }

  /** Failure paths: keep the approved scheduled-release boost available while admission is open. */
  private async settle(outcome: JobOutcome, released: string[]): Promise<JobOutcome> {
    if (this.lifecycle?.stopping) return outcome;
    const b = await this.writeBoost(released);
    return b === 'failed' && outcome.ok ? failed('Failed to write release boost') : outcome;
  }

  private fail(e: DependencyError): JobOutcome {
    this.logger.error({ kind: e.kind, cause: e.cause }, e.message);
    return failed(e.message);
  }
}

export { Updater, newlyReleased };
