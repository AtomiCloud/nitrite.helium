import type { PlainDate } from '../util/plain_date.ts';
import { Ok, Res, type Result } from './core/result.ts';
import type { DependencyError, SchedulePort, StoredSchedule } from './ports.ts';
import type { ZincDate } from '../util/zinc_date.ts';

// What the schedule updater should walk, and what is already open.
interface CheckResult {
  // first date to (re)check: the last stored date that actually has trains
  from: PlainDate;
  // walk no further than ~5 months ahead
  to: PlainDate;
  // zinc dates (dd-mm-yyyy) that already have at least one train
  open: Set<string>;
}

// A stored schedule row "has trains" when it does not exclude every timing in
// some direction. Rows written for not-yet-released dates exclude everything.
// With no timing data at all we cannot tell, so treat the row as open: never
// re-announce stored dates as fresh releases because timings were missing.
const hasTrains = (s: StoredSchedule, jTimings: string[], wTimings: string[]): boolean =>
  (jTimings.length === 0 && wTimings.length === 0) ||
  s.jToWExcluded.length < jTimings.length ||
  s.wToJExcluded.length < wTimings.length;

class Checker {
  constructor(
    private readonly schedules: SchedulePort,
    private readonly zincDate: ZincDate,
  ) {}

  Check(jTimings: string[], wTimings: string[]): Result<CheckResult, DependencyError> {
    return Res.async(async () => {
      const today = this.zincDate.today();
      const to = today.endOfMonthAfter(5);

      return this.schedules.Latest().andThen(async latest => {
        const latestDate = latest == null ? today : this.zincDate.from(latest);
        if (latest == null || latestDate.compare(today) < 0)
          return Ok<CheckResult, DependencyError>({
            from: today,
            to,
            open: new Set<string>(),
          });

        return this.schedules.Range(this.zincDate.to(today), latest).map(rows => {
          const open = new Set(
            rows.filter(r => r.date != null && hasTrains(r, jTimings, wTimings)).map(r => r.date as string),
          );
          // Restart from the last date that has trains, so dates stored as
          // "no trains" (not yet released) are re-checked until they open.
          const lastOpen = [...open]
            .map(d => this.zincDate.from(d))
            .sort((a, b) => a.compare(b))
            .at(-1);
          return { from: lastOpen ?? today, to, open } satisfies CheckResult;
        });
      });
    });
  }
}

export { Checker, hasTrains };
export type { CheckResult };
