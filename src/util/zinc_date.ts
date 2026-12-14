import { PlainDate } from './plain_date.ts';

/** KTMB's business calendar. "Today" is the calendar date in this zone, not the host's zone. */
const BUSINESS_ZONE = 'Asia/Kuala_Lumpur';

/** Boundary codec between the legacy Zinc wire format (`dd-MM-yyyy`) and `PlainDate`. */
class ZincDate {
  /** Validated parse: an impossible date (31-02-2027) or wrong shape is `undefined`. */
  tryFrom(s: string): PlainDate | undefined {
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    return m ? PlainDate.of(Number(m[3]), Number(m[2]), Number(m[1])) : undefined;
  }

  /** As `tryFrom`, but throws: for data that must already be valid (e.g. stored by Zinc). */
  from(s: string): PlainDate {
    const d = this.tryFrom(s);
    if (d === undefined) throw new RangeError(`invalid dd-MM-yyyy date: ${s}`);
    return d;
  }

  to(date: PlainDate): string {
    return date.zinc();
  }

  /** Today's calendar date in the business zone. */
  today(now: Date = new Date(), zone: string = BUSINESS_ZONE): PlainDate {
    return PlainDate.ofInstant(now, zone);
  }
}

export { ZincDate, BUSINESS_ZONE };
