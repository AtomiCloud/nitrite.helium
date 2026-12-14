import type { Logger } from 'pino';
import { AggregateFailure, type BookingPort, type DependencyError } from './ports.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import { done, failed, interrupted, type JobOutcome } from './outcome.ts';

class Reverter {
  constructor(
    private readonly logger: Logger,
    private readonly bookings: BookingPort,
    private readonly lifecycle: Lifecycle,
  ) {}

  // Only bookings stuck in Buying past this age are listed and reverted.
  // zinc's non-force revert enforces the same threshold server-side, so even
  // a mislisted booking can never be reverted mid-purchase (the race that got
  // the original reverter removed).
  static readonly stuckForMinutes = 5;

  async Revert(): Promise<JobOutcome> {
    this.logger.info('Starting reverting');

    const tix = await this.bookings.StuckBuying(Reverter.stuckForMinutes).serial();
    if (tix[0] === 'err') {
      this.logger.error({ kind: tix[1].kind, cause: tix[1].cause }, tix[1].message);
      return failed(tix[1].message);
    }

    const failures: DependencyError[] = [];
    for (const ticket of tix[1]) {
      // a stop request ends the batch: no new revert calls are started while draining
      if (this.lifecycle.stopping) {
        this.logger.warn({ remaining: tix[1].length }, 'Stop requested; not starting further reverts');
        return failures.length > 0 ? failed('Revert interrupted after failures') : interrupted;
      }
      this.logger.info({ ticket: ticket.id }, 'Reverting ticket');
      const r = await this.bookings.Revert(ticket.id).serial();
      if (r[0] === 'err') failures.push(r[1]);
    }

    if (failures.length > 0) {
      const agg = new AggregateFailure('Failed to revert some tickets, see errors', failures);
      this.logger.error({ failed: failures.length, errors: agg.errors }, agg.message);
      return failed(agg.message);
    }
    this.logger.info({ reverted: tix[1].length }, 'Completed reverting');
    return done;
  }
}

export { Reverter };
