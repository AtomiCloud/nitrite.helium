import type { Result } from './core/result.ts';

/**
 * Helium-owned view of Zinc. Use cases depend on these ports and these error words; the generated
 * Zinc SDK, its models and its transport Problems stay inside the Zinc adapter
 * (diene-corpus A306: on clients only the data layer sees Problems).
 */
type DependencyErrorKind = 'not_found' | 'unauthenticated' | 'unauthorized' | 'dependency_failed';

class DependencyError {
  constructor(
    readonly kind: DependencyErrorKind,
    readonly message: string,
    /** Sanitized reference to the upstream failure (status, type, title, traceId); never the Problem payload. */
    readonly cause: unknown,
  ) {}
}

/** Some of a batch of per-item operations failed. */
class AggregateFailure {
  constructor(
    readonly message: string,
    readonly errors: DependencyError[],
  ) {}
}

type Direction = 'JToW' | 'WToJ';

interface StoredSchedule {
  date?: string | undefined;
  jToWExcluded: string[];
  wToJExcluded: string[];
}

interface ScheduleWrite {
  date: string;
  jToWExcluded: string[];
  wToJExcluded: string[];
}

interface SchedulePort {
  Timings(direction: Direction): Result<string[], DependencyError>;
  /** Latest stored schedule date (dd-MM-yyyy); `undefined` when nothing is stored yet. */
  Latest(): Result<string | undefined, DependencyError>;
  Range(from: string, to: string): Result<StoredSchedule[], DependencyError>;
  BulkUpdate(rows: ScheduleWrite[]): Result<void, DependencyError>;
}

interface BookingRef {
  id: string;
}

interface BookingPort {
  RefundCandidates(): Result<BookingRef[], DependencyError>;
  Refund(id: string): Result<void, DependencyError>;
  StuckBuying(stuckForMinutes: number): Result<BookingRef[], DependencyError>;
  Revert(id: string): Result<void, DependencyError>;
}

export { DependencyError, AggregateFailure };
export type { DependencyErrorKind, Direction, StoredSchedule, ScheduleWrite, SchedulePort, BookingRef, BookingPort };
