import type { ZincDate } from '../util/zinc_date.ts';
import type { Checker, CheckResult } from './checker.ts';
import type { Logger } from 'pino';
import type { Populator } from './populator.ts';
import { Ok, type Result } from './core/result.ts';
import type { RetrieveResult } from './interfaces.ts';
import type { DependencyError, SchedulePort } from './ports.ts';
import type { ReleaseBoost } from './release_boost.ts';

// Dates KTMB has newly opened: retrieved with trains, not open before.
const newlyReleased = (retrieved: RetrieveResult[], open: Set<string>, toZinc: (d: Date) => string): string[] =>
  retrieved
    .filter(r => r.jToW.length > 0 || r.wToJ.length > 0)
    .map(r => toZinc(r.date))
    .filter(d => !open.has(d));

type Gathered = [string[], string[], CheckResult, RetrieveResult[]];

class Updater {
  constructor(
    private readonly schedules: SchedulePort,
    private readonly zincDate: ZincDate,
    private readonly checker: Checker,
    private readonly logger: Logger,
    private readonly populator: Populator,
    private readonly boost: ReleaseBoost,
  ) {}

  getAll(): Result<Gathered, DependencyError> {
    return this.schedules.Timings('JToW').andThen(j =>
      this.schedules.Timings('WToJ').andThen(w =>
        this.checker.Check(j, w).map(async check => {
          this.logger.info({ from: check.from, to: check.to, open: check.open.size }, 'Walking KTMB schedule');
          const retrieved = await this.populator.Retrieve(check.from, check.to);
          return [j, w, check, retrieved] as Gathered;
        }),
      ),
    );
  }

  async Update(): Promise<void> {
    const rr = this.getAll().andThen(async ([j, w, check, retrieved]): Promise<Result<string[], DependencyError>> => {
      this.logger.info({ retrieved: retrieved.length }, 'Retrieved schedules');

      // Nothing new on KTMB (the usual 10-minute run): nothing to store.
      if (retrieved.length === 0) return Ok([] as string[]);

      return this.schedules
        .BulkUpdate(
          retrieved.map(r => ({
            date: this.zincDate.to(r.date),
            jToWExcluded: j.filter(t => !r.jToW.includes(t)),
            wToJExcluded: w.filter(t => !r.wToJ.includes(t)),
          })),
        )
        .map(() => newlyReleased(retrieved, check.open, d => this.zincDate.to(d)));
    });
    let released: string[] = [];
    if (await rr.isErr()) {
      // The one place this job maps a failure: log it (cause preserved) and carry on.
      const e = await rr.unwrapErr();
      this.logger.error({ kind: e.kind, cause: e.cause }, e.message);
    } else {
      released = await rr.unwrap();
      this.logger.info({ released: released.length }, 'Successfully updated Zinc API on new schedules');
    }
    // Always run: announced releases must boost even if the KTMB walk failed.
    try {
      await this.boost.Add(released);
    } catch (e) {
      this.logger.error({ error: e }, 'Failed to write release boost');
    }
  }
}

export { Updater, newlyReleased };
