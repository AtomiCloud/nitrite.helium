import { afterEach, describe, test } from 'bun:test';
import 'should';
import { PlainDate } from './plain_date.ts';

const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) Reflect.deleteProperty(process.env, 'TZ');
  else process.env.TZ = originalTz;
});

describe('PlainDate', () => {
  test('impossible dates are refused, never normalised', () => {
    // Arrange / Act / Assert
    (PlainDate.of(2027, 2, 31) === undefined).should.be.true();
    (PlainDate.of(2027, 13, 1) === undefined).should.be.true();
    (PlainDate.of(2027, 1, 0) === undefined).should.be.true();
    (PlainDate.of(2027.5, 1, 1) === undefined).should.be.true();
    (PlainDate.of(2028, 2, 29) !== undefined).should.be.true();
  });

  test('wire formats are produced only by format methods and are zone independent', () => {
    // Arrange
    for (const tz of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      const d = PlainDate.of(2027, 3, 5)!;

      // Act / Assert
      d.iso().should.equal('2027-03-05');
      d.zinc().should.equal('05-03-2027');
      d.web().should.equal('5 Mar 2027');
      d.mobile().should.equal('2027-03-05T00:00:00');
    }
  });

  test('arithmetic crosses month, year and leap boundaries', () => {
    // Arrange
    const d = PlainDate.of(2027, 12, 30)!;

    // Act / Assert
    d.addDays(3).iso().should.equal('2028-01-02');
    PlainDate.of(2028, 2, 28)!.addDays(1).iso().should.equal('2028-02-29');
    d.daysUntil(PlainDate.of(2028, 1, 2)!).should.equal(3);
    d.compare(PlainDate.of(2028, 1, 2)!).should.be.below(0);
    PlainDate.of(2027, 8, 31)!.endOfMonthAfter(6).iso().should.equal('2028-02-29');
  });

  test('ofInstant reads the calendar date in the given zone', () => {
    // Arrange
    const instant = new Date('2026-12-14T17:00:00.000Z');

    // Act / Assert
    PlainDate.ofInstant(instant, 'Asia/Kuala_Lumpur').iso().should.equal('2026-12-15');
    PlainDate.ofInstant(instant, 'America/Los_Angeles').iso().should.equal('2026-12-14');
  });
});

describe('PlainDate low years, leap centuries and bounds (no 19xx mapping)', () => {
  test('arithmetic in years 1-99 stays in those years', () => {
    // Arrange
    const first = PlainDate.of(1, 1, 1)!;

    // Act / Assert
    first.addDays(1).iso().should.equal('0001-01-02');
    first.addDays(364).iso().should.equal('0001-12-31');
    first.addDays(365).iso().should.equal('0002-01-01');
    PlainDate.of(99, 12, 31)!.addDays(1).iso().should.equal('0100-01-01');
    first.daysUntil(PlainDate.of(1, 1, 2)!).should.equal(1);
    first.endOfMonthAfter(1).iso().should.equal('0001-02-28');
    PlainDate.of(4, 1, 31)!.endOfMonthAfter(1).iso().should.equal('0004-02-29');
  });

  test('leap-century rules: 1900 and 2100 are not leap, 2000 and 400 are', () => {
    // Arrange / Act / Assert
    (PlainDate.of(1900, 2, 29) === undefined).should.be.true();
    (PlainDate.of(2100, 2, 29) === undefined).should.be.true();
    (PlainDate.of(2000, 2, 29) !== undefined).should.be.true();
    (PlainDate.of(400, 2, 29) !== undefined).should.be.true();
    PlainDate.of(1900, 2, 28)!.addDays(1).iso().should.equal('1900-03-01');
    PlainDate.of(2000, 2, 28)!.addDays(1).iso().should.equal('2000-02-29');
  });

  test('arithmetic that leaves 0001-01-01..9999-12-31 throws instead of producing an out-of-range value', () => {
    // Arrange / Act / Assert
    (() => PlainDate.of(1, 1, 1)!.addDays(-1)).should.throw(RangeError);
    (() => PlainDate.of(9999, 12, 31)!.addDays(1)).should.throw(RangeError);
    (() => PlainDate.of(9999, 12, 1)!.endOfMonthAfter(1)).should.throw(RangeError);
  });
});
