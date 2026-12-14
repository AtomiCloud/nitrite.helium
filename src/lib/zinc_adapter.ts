import type { Api } from './zinc/Api.ts';
import type { Utility } from '../utility.ts';
import type { ProblemDetails } from '../errors/problem_details.ts';
import { toUpstreamRef } from '../errors/problem_decoder.ts';
import { Err, Ok, Res, type Result } from './core/result.ts';
import {
  type BookingPort,
  type BookingRef,
  DependencyError,
  type DependencyErrorKind,
  type Direction,
  type SchedulePort,
  type ScheduleWrite,
  type StoredSchedule,
} from './ports.ts';

const kindOf = (status: number): DependencyErrorKind => {
  if (status === 404) return 'not_found';
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'unauthorized';
  return 'dependency_failed';
};

/** Interpret an upstream transport Problem once, here, and keep it as the cause. */
const toDependencyError = (p: ProblemDetails, context: string): DependencyError =>
  new DependencyError(kindOf(p.status), `${context} (upstream status ${p.status})`, toUpstreamRef(p));

/** The only place that knows the generated Zinc SDK, its models and its Problems. */
class ZincAdapter implements SchedulePort, BookingPort {
  constructor(
    private readonly zinc: Api,
    private readonly utility: Utility,
  ) {}

  private call<T>(f: Parameters<Utility['toResult']>[0], context: string): Result<T, DependencyError> {
    return (this.utility.toResult(f, context) as Result<T, ProblemDetails>).mapErr(p => toDependencyError(p, context));
  }

  Timings(direction: Direction): Result<string[], DependencyError> {
    return this.call<{ principal?: { timings?: string[] | null } }>(
      () => this.zinc.vTimingDetail(direction, '1.0'),
      `Failed to get ${direction} train timings`,
    ).map(r => r.principal?.timings ?? []);
  }

  Latest(): Result<string | undefined, DependencyError> {
    return Res.async(async () => {
      const r = await this.call<{ date?: string | null }>(
        () => this.zinc.vScheduleLatestDetail('1.0'),
        'Failed to get the latest stored schedule',
      ).serial();
      if (r[0] === 'ok') return Ok<string | undefined, DependencyError>(r[1].date ?? undefined);
      // nothing stored yet is a domain state, not a failure
      if (r[1].kind === 'not_found') return Ok<string | undefined, DependencyError>(undefined);
      return Err<string | undefined, DependencyError>(r[1]);
    });
  }

  Range(from: string, to: string): Result<StoredSchedule[], DependencyError> {
    return this.call<
      {
        date?: string | null;
        jToWExcluded?: string[] | null;
        wToJExcluded?: string[] | null;
      }[]
    >(() => this.zinc.vScheduleRangeDetail(from, to, '1.0'), 'Failed to get stored schedules').map(rows =>
      rows.map(r => ({
        date: r.date ?? undefined,
        jToWExcluded: r.jToWExcluded ?? [],
        wToJExcluded: r.wToJExcluded ?? [],
      })),
    );
  }

  BulkUpdate(rows: ScheduleWrite[]): Result<void, DependencyError> {
    return this.call<unknown>(
      () =>
        this.zinc.vScheduleBulkUpdate('1.0', {
          schedules: rows.map(r => ({
            date: r.date,
            record: {
              confirmed: true,
              jToWExcluded: r.jToWExcluded,
              wToJExcluded: r.wToJExcluded,
            },
          })),
        }),
      'Failed to update Zinc API on new schedules',
    ).map(() => undefined);
  }

  RefundCandidates(): Result<BookingRef[], DependencyError> {
    return this.call<BookingRef[]>(
      () => this.zinc.vBookingMachineRefundDetail('1.0'),
      'Failed to retrieve list of tickets to be refunded',
    ).map(t => t.map(x => ({ id: x.id })));
  }

  Refund(id: string): Result<void, DependencyError> {
    return this.call<unknown>(
      () => this.zinc.vBookingMachineRefundCreate(id, '1.0'),
      `Failed to refund ticket ${id}`,
    ).map(() => undefined);
  }

  StuckBuying(stuckForMinutes: number): Result<BookingRef[], DependencyError> {
    return this.call<BookingRef[]>(
      () =>
        this.zinc.vBookingDetail('1.0', {
          Status: 'Buying',
          StuckForMinutes: stuckForMinutes,
        }),
      'Failed to list of bookings that is in the buying state',
    ).map(t => t.map(x => ({ id: x.id })));
  }

  Revert(id: string): Result<void, DependencyError> {
    return this.call<unknown>(
      () => this.zinc.vBookingMachineRevertCreate(id, '1.0'),
      `Failed to revert ticket ${id}`,
    ).map(() => undefined);
  }
}

export { ZincAdapter, toDependencyError };
