const MS_PER_DAY = 86_400_000;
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
    if (![year, month, day].every(Number.isInteger) || year < 1 || year > 9999) return undefined;
    const d = new Date(Date.UTC(year, month - 1, day));
    d.setUTCFullYear(year); // years < 100 would otherwise be mapped to 19xx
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
    return Math.round(Date.UTC(this.year, this.month - 1, this.day) / MS_PER_DAY);
  }

  private static fromEpochDay(n: number): PlainDate {
    const d = new Date(n * MS_PER_DAY);
    return new PlainDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  addDays(days: number): PlainDate {
    return PlainDate.fromEpochDay(this.epochDay + days);
  }

  daysUntil(other: PlainDate): number {
    return other.epochDay - this.epochDay;
  }

  /** Last day of the month, `months` months after this date's month. */
  endOfMonthAfter(months: number): PlainDate {
    const d = new Date(Date.UTC(this.year, this.month - 1 + months + 1, 0));
    return new PlainDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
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
