import type { Logger } from 'pino';
import { AggregateFailure, type BookingPort, type DependencyError } from './ports.ts';

class Refunder {
  constructor(
    private readonly logger: Logger,
    private readonly bookings: BookingPort,
  ) {}

  async Refund(): Promise<void> {
    this.logger.info('Starting refunding');

    const tickets = await this.bookings.RefundCandidates().serial();
    if (tickets[0] === 'err') {
      this.logger.error({ kind: tickets[1].kind, cause: tickets[1].cause }, tickets[1].message);
      this.logger.info('Completed refunding');
      return;
    }

    const failures: DependencyError[] = [];
    for (const ticket of tickets[1]) {
      this.logger.info({ ticket: ticket.id }, 'Refunding ticket');
      const r = await this.bookings.Refund(ticket.id).serial();
      if (r[0] === 'err') failures.push(r[1]);
    }

    if (failures.length > 0) {
      const agg = new AggregateFailure('Failed to refund some tickets, see errors', failures);
      this.logger.error({ failed: failures.length, errors: agg.errors }, agg.message);
    } else {
      this.logger.info({ refunded: tickets[1].length }, 'Completed refunding');
    }
    this.logger.info('Completed refunding');
  }
}

export { Refunder };
