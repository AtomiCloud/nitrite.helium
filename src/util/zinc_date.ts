const MS_PER_DAY = 86_400_000;
/** KTMB's business calendar. "Today" is the calendar date in this zone, not the host's zone. */
const BUSINESS_ZONE = 'Asia/Kuala_Lumpur';

/**
 * Calendar dates (no time, no zone) at the Zinc boundary.
 *
 * A date-only value is represented as a `Date` at **00:00 UTC** of that calendar day, and is only
 * ever read with UTC getters, so parse -> format round-trips in any host timezone (including west of UTC).
 * The legacy Zinc wire format is `dd-MM-yyyy`.
 */
class ZincDate {
  /** Validated parse of dd-MM-yyyy: an impossible calendar date (31-02-2027) is `undefined`, never normalised. */
  tryFrom(s: string): Date | undefined {
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    if (!m) return undefined;
    const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const d = new Date(Date.UTC(year, month - 1, day));
    const same = d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
    return same ? d : undefined;
  }

  /** As `tryFrom`, but throws: for data that must already be valid (e.g. stored by Zinc). */
  from(s: string): Date {
    const d = this.tryFrom(s);
    if (d === undefined) throw new RangeError(`invalid dd-MM-yyyy date: ${s}`);
    return d;
  }

  to(date: Date): string {
    const day = date.getUTCDate().toString().padStart(2, '0');
    const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
    const year = date.getUTCFullYear().toString();
    return `${day}-${month}-${year}`;
  }

  /** Today's calendar date in the business zone. */
  today(now: Date = new Date(), zone: string = BUSINESS_ZONE): Date {
    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    return new Date(`${iso}T00:00:00.000Z`);
  }

  addDays(date: Date, days: number): Date {
    return new Date(date.getTime() + days * MS_PER_DAY);
  }

  /** Whole calendar days from `from` to `to`. */
  daysBetween(from: Date, to: Date): number {
    return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
  }

  /** Last calendar day of the month, `months` months after `date`'s month. */
  endOfMonthAfter(date: Date, months: number): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0));
  }
}

export { ZincDate, BUSINESS_ZONE };
