import { describe, test } from 'bun:test';
import 'should';
import pino from 'pino';
import { Ok, Err } from './core/result.ts';
import { Refunder } from './refunder.ts';
import { Reverter } from './reverter.ts';
import { DependencyError, type BookingPort } from './ports.ts';
import { Lifecycle } from '../system/lifecycle.ts';

const log = pino({ enabled: false });
const lifecycle = () => new Lifecycle({ exit: () => {}, log: () => {} });
const port = (o: Partial<BookingPort>): BookingPort => ({
  RefundCandidates: () => Ok([]),
  Refund: () => Ok(undefined),
  StuckBuying: () => Ok([]),
  Revert: () => Ok(undefined),
  ...o,
});
const boom = new DependencyError('dependency_failed', 'zinc down', { status: 503 });

describe('batch job outcomes', () => {
  test('no work is a valid success', async () => {
    // Arrange
    const r = new Refunder(log, port({}), lifecycle());

    // Act
    const o = await r.Refund();

    // Assert
    o.ok.should.be.true();
  });

  test('failed listing and failed items are failures (nonzero exit upstream)', async () => {
    // Arrange
    const listFail = new Refunder(log, port({ RefundCandidates: () => Err(boom) }), lifecycle());
    const itemFail = new Reverter(
      log,
      port({
        StuckBuying: () => Ok([{ id: 'a' }, { id: 'b' }]),
        Revert: id => (id === 'a' ? Err(boom) : Ok(undefined)),
      }),
      lifecycle(),
    );

    // Act
    const a = await listFail.Refund();
    const b = await itemFail.Revert();

    // Assert
    a.ok.should.be.false();
    b.ok.should.be.false();
  });

  test('a stop request prevents new batch calls from starting', async () => {
    // Arrange
    const lc = lifecycle();
    const started: string[] = [];
    const r = new Refunder(
      log,
      port({
        RefundCandidates: () => Ok([{ id: 'a' }, { id: 'b' }, { id: 'c' }]),
        Refund: id => {
          started.push(id);
          void lc.shutdown();
          return Ok(undefined);
        },
      }),
      lc,
    );

    // Act
    const o = await r.Refund();

    // Assert
    started.should.eql(['a']);
    (o.ok && o.interrupted === true).should.be.true();
  });
});
