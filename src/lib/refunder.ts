import type { Logger } from 'pino';
import { AggregateFailure, type BookingPort, type DependencyError } from './ports.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import { done, failed, interrupted, type JobOutcome } from './outcome.ts';

class Refunder {
  constructor(
    private readonly logger: Logger,
    private readonly bookings: BookingPort,
    private readonly lifecycle: Lifecycle,
  ) {}

  async Refund(): Promise<JobOutcome> {
    this.logger.info('Starting refunding');

    const tickets = await this.bookings.RefundCandidates().serial();
    if (tickets[0] === 'err') {
      this.logger.error({ kind: tickets[1].kind, cause: tickets[1].cause }, tickets[1].message);
      return failed(tickets[1].message);
    }

    const failures: DependencyError[] = [];
    for (const ticket of tickets[1]) {
      // a stop request ends the batch: no new refund calls are started while draining
      if (this.lifecycle.stopping) {
        this.logger.warn({ remaining: tickets[1].length }, 'Stop requested; not starting further refunds');
        return failures.length > 0 ? failed('Refund interrupted after failures') : interrupted;
      }
      this.logger.info({ ticket: ticket.id }, 'Refunding ticket');
      const r = await this.bookings.Refund(ticket.id).serial();
      if (r[0] === 'err') failures.push(r[1]);
    }

    if (failures.length > 0) {
      const agg = new AggregateFailure('Failed to refund some tickets, see errors', failures);
      this.logger.error({ failed: failures.length, errors: agg.errors }, agg.message);
      return failed(agg.message);
    }
    this.logger.info({ refunded: tickets[1].length }, 'Completed refunding');
    return done;
  }
}

export { Refunder };
