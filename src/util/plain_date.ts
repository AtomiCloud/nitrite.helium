const MS_PER_DAY = 86_400_000;
const MIN_YEAR = 1;
const MAX_YEAR = 9999;

/** Midnight UTC of a calendar date. `Date.UTC` maps years 0-99 to 1900-1999, so set the year explicitly. */
const utcMidnight = (year: number, month0: number, day: number): Date => {
  const d = new Date(0);
  d.setUTCFullYear(year, month0, day);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/**
 * A calendar date: year, month, day. No time, no zone, so it cannot shift with the host timezone.
 * Immutable; construction validates (31 Feb is never normalised). Wire formats (Zinc dd-MM-yyyy,
 * KTMB web and mobile) are produced only at the boundaries via the format methods.
 */
class PlainDate {
  private constructor(
    readonly year: number,
    readonly month: number,
    readonly day: number,
  ) {}

  /** Validated constructor; `undefined` for an impossible date. */
  static of(year: number, month: number, day: number): PlainDate | undefined {
    if (![year, month, day].every(Number.isInteger) || year < MIN_YEAR || year > MAX_YEAR) return undefined;
    const d = utcMidnight(year, month - 1, day);
    const same = d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
    return same ? new PlainDate(year, month, day) : undefined;
  }

  /** The calendar date of an instant, as seen in the given IANA zone. */
  static ofInstant(now: Date, zone: string): PlainDate {
    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const [y, m, d] = iso.split('-').map(Number);
    return PlainDate.of(y, m, d) as PlainDate;
  }

  private get epochDay(): number {
    return Math.round(utcMidnight(this.year, this.month - 1, this.day).getTime() / MS_PER_DAY);
  }

  /** Result is revalidated against the supported year range; arithmetic that leaves it throws. */
  private static fromDate(d: Date): PlainDate {
    const r = PlainDate.of(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    if (r === undefined) throw new RangeError('date arithmetic left the supported range 0001-01-01..9999-12-31');
    return r;
  }

  private static fromEpochDay(n: number): PlainDate {
    return PlainDate.fromDate(new Date(n * MS_PER_DAY));
  }

  addDays(days: number): PlainDate {
    return PlainDate.fromEpochDay(this.epochDay + days);
  }

  daysUntil(other: PlainDate): number {
    return other.epochDay - this.epochDay;
  }

  /** Last day of the month, `months` months after this date's month. */
  endOfMonthAfter(months: number): PlainDate {
    return PlainDate.fromDate(utcMidnight(this.year, this.month - 1 + months + 1, 0));
  }

  compare(other: PlainDate): number {
    return this.epochDay - other.epochDay;
  }

  equals(other: PlainDate): boolean {
    return this.compare(other) === 0;
  }

  /** yyyy-MM-dd */
  iso(): string {
    return `${pad(this.year, 4)}-${pad(this.month)}-${pad(this.day)}`;
  }

  /** dd-MM-yyyy (legacy Zinc wire format) */
  zinc(): string {
    return `${pad(this.day)}-${pad(this.month)}-${pad(this.year, 4)}`;
  }

  /** `D MMM YYYY` (KTMB web form) */
  web(): string {
    return `${this.day} ${MONTHS[this.month - 1]} ${this.year}`;
  }

  /** yyyy-MM-ddT00:00:00 (KTMB mobile API) */
  mobile(): string {
    return `${this.iso()}T00:00:00`;
  }

  toString(): string {
    return this.iso();
  }

  toJSON(): string {
    return this.iso();
  }
}

export { PlainDate };
