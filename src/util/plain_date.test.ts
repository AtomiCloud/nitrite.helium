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
