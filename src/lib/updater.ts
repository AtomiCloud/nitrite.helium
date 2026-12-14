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
const newlyReleased = (retrieved: RetrieveResult[], open: Set<string>, toZinc: (d: Date) => string): string[] =>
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
    let released: string[] = [];
    let problem: string | undefined;

    const j = await this.schedules.Timings('JToW').serial();
    const w = await this.schedules.Timings('WToJ').serial();
    if (j[0] === 'err' || w[0] === 'err') {
      const e = j[0] === 'err' ? j[1] : (w as ['err', DependencyError])[1];
      this.logger.error({ kind: e.kind, cause: e.cause }, e.message);
      problem = e.message;
    } else {
      const check = await this.checker.Check(j[1], w[1]).serial();
      if (check[0] === 'err') {
        this.logger.error({ kind: check[1].kind, cause: check[1].cause }, check[1].message);
        problem = check[1].message;
      } else {
        this.logger.info({ from: check[1].from, to: check[1].to, open: check[1].open.size }, 'Walking KTMB schedule');
        const walked = await this.populator.Retrieve(check[1].from, check[1].to);
        if (!walked.ok) {
          this.logger.error({ reason: walked.error.message }, 'Failed to walk the KTMB schedule');
          problem = walked.error.message;
        } else {
          const retrieved = walked.value;
          this.logger.info({ retrieved: retrieved.length }, 'Retrieved schedules');
          // Nothing new on KTMB (the usual 10-minute run): nothing to store.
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
              problem = stored[1].message;
            } else {
              released = newlyReleased(retrieved, check[1].open, d => this.zincDate.to(d));
              this.logger.info({ released: released.length }, 'Successfully updated Zinc API on new schedules');
            }
          }
        }
      }
    }

    // Always run: announced releases must boost even if the KTMB walk failed.
    try {
      await this.boost.Add(released);
    } catch (e) {
      this.logger.error({ error: e }, 'Failed to write release boost');
      problem ??= 'Failed to write release boost';
    }

    if (problem != null) return failed(problem);
    return this.lifecycle?.stopping ? interrupted : done;
  }
}

export { Updater, newlyReleased };
