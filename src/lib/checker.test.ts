import { describe, test } from 'bun:test';
import 'should';
import { Err, Ok, type Result } from './core/result.ts';
import { Checker, hasTrains } from './checker.ts';
import { DependencyError, type SchedulePort, type StoredSchedule } from './ports.ts';
import { ZincDate } from '../util/zinc_date.ts';

const z = new ZincDate();

const port = (o: Partial<SchedulePort>): SchedulePort => ({
  Timings: () => Ok([]),
  Latest: () => Ok(undefined),
  Range: () => Ok([]),
  BulkUpdate: () => Ok(undefined),
  ...o,
});

const row = (date: string, jEx: string[], wEx: string[]): StoredSchedule => ({
  date,
  jToWExcluded: jEx,
  wToJExcluded: wEx,
});

const settle = <T, E>(r: Result<T, E>) => r.serial();

describe('hasTrains', () => {
  test('a row excluding every timing has no trains; missing timings count as open', () => {
    // Arrange
    const closed = row('01-01-2027', ['a', 'b'], ['c']);
    const open = row('01-01-2027', ['a'], ['c']);

    // Act / Assert
    hasTrains(closed, ['a', 'b'], ['c']).should.be.false();
    hasTrains(open, ['a', 'b'], ['c']).should.be.true();
    hasTrains(closed, [], []).should.be.true();
  });
});

describe('Checker', () => {
  test('nothing stored starts at today with nothing open', async () => {
    // Arrange
    const checker = new Checker(port({ Latest: () => Ok(undefined) }), z);

    // Act
    const r = await settle(checker.Check(['a'], ['b']));

    // Assert
    r[0].should.equal('ok');
    if (r[0] !== 'ok') throw new Error('unreachable');
    r[1].open.size.should.equal(0);
    z.to(r[1].from).should.equal(z.to(z.today()));
  });

  test('restarts from the last stored date that has trains', async () => {
    // Arrange
    const today = z.today();
    const d1 = z.to(z.addDays(today, 1));
    const d2 = z.to(z.addDays(today, 2));
    const d3 = z.to(z.addDays(today, 3));
    const checker = new Checker(
      port({
        Latest: () => Ok(d3),
        Range: () => Ok([row(d1, [], []), row(d2, ['a'], ['b']), row(d3, ['a'], ['b'])]),
      }),
      z,
    );

    // Act
    const r = await settle(checker.Check(['a'], ['b']));

    // Assert
    if (r[0] !== 'ok') throw new Error('expected ok');
    [...r[1].open].should.eql([d1]);
    z.to(r[1].from).should.equal(d1);
  });

  test('a port failure surfaces as a Helium-owned DependencyError, not a transport Problem', async () => {
    // Arrange
    const boom = new DependencyError('dependency_failed', 'zinc down', {
      status: 503,
    });
    const checker = new Checker(port({ Latest: () => Err(boom) }), z);

    // Act
    const r = await settle(checker.Check([], []));

    // Assert
    r[0].should.equal('err');
    if (r[0] !== 'err') throw new Error('expected err');
    (r[1] instanceof DependencyError).should.be.true();
    r[1].cause!.should.eql({ status: 503 });
  });
});
