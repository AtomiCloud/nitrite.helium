import { afterEach, describe, test } from 'bun:test';
import 'should';
import { ZincDate } from './zinc_date.ts';

const z = new ZincDate();
const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) process.env.TZ = undefined as unknown as string;
  else process.env.TZ = originalTz;
});

describe('ZincDate', () => {
  for (const tz of ['UTC', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Kuala_Lumpur', 'Pacific/Kiritimati']) {
    test(`round-trips dd-MM-yyyy in ${tz}`, () => {
      // Arrange
      process.env.TZ = tz;
      const inputs = ['01-01-2027', '29-02-2028', '31-12-2026', '15-03-2027'];

      // Act
      const out = inputs.map(s => z.to(z.from(s)));

      // Assert
      out.should.eql(inputs);
    });
  }

  test('today uses the business zone calendar date, not the host zone', () => {
    // Arrange: 2026-12-14 17:00Z is already 2026-12-15 01:00 in Kuala Lumpur
    const now = new Date('2026-12-14T17:00:00.000Z');
    process.env.TZ = 'America/Los_Angeles';

    // Act
    const today = z.today(now);

    // Assert
    z.to(today).should.equal('15-12-2026');
  });

  test('addDays, daysBetween and endOfMonthAfter are calendar arithmetic', () => {
    // Arrange
    const d = z.from('30-12-2026');

    // Act / Assert
    z.to(z.addDays(d, 3)).should.equal('02-01-2027');
    z.daysBetween(d, z.from('02-01-2027')).should.equal(3);
    z.to(z.endOfMonthAfter(z.from('14-12-2026'), 5)).should.equal('31-05-2027');
    z.to(z.endOfMonthAfter(z.from('31-08-2027'), 6)).should.equal('29-02-2028');
  });
});

describe('ZincDate validation', () => {
  test('impossible calendar dates are rejected, not normalised', () => {
    // Arrange
    const bad = ['31-02-2027', '29-02-2027', '00-01-2027', '15-13-2027', '1-1-2027', '2027-01-01', 'xx'];

    // Act / Assert
    for (const s of bad) (z.tryFrom(s) === undefined).should.be.true();
    (() => z.from('31-02-2027')).should.throw(RangeError);
  });

  test('valid dates including leap day parse', () => {
    // Arrange / Act / Assert
    z.to(z.tryFrom('29-02-2028')!).should.equal('29-02-2028');
  });
});
