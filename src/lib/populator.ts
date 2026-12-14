import type { PlainDate } from '../util/plain_date.ts';
import type { Logger } from 'pino';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { RetrieveResult } from './interfaces.ts';
import type { PopulatorConfig } from '../config/populator.config.ts';
import { __ } from '../utility.ts';
import { ZincDate } from '../util/zinc_date.ts';
import type { Lifecycle } from '../system/lifecycle.ts';
import type { SearchFailure } from '../domain/search_result.ts';

/** Rows retrieved so far; `failure` is set when the walk stopped early because a call failed. */
interface Walk {
  rows: RetrieveResult[];
  failure?: SearchFailure;
}

class Populator {
  constructor(
    private readonly config: PopulatorConfig,
    private readonly logger: Logger,
    private readonly builder: SearcherBuilder,
    private readonly zincDate: ZincDate = new ZincDate(),
    private readonly lifecycle?: Lifecycle,
  ) {}

  async Retrieve(from: PlainDate, to: PlainDate): Promise<Walk> {
    // Direct to KTMB with a spoofed X-Real-IP, like the live multi-watch
    // streams. The legacy proxy pool answers 407 for every proxy (Nov 2026),
    // and a failed date stops the walk, so a dead pool froze new dates.
    const built = await this.builder.BuildLoaded(undefined, true, false);
    if (!built.ok) return { rows: [], failure: built.error };
    const searcher = built.value;

    const ret: RetrieveResult[] = [];

    // Calculate the number of days between the two dates
    const totalDays = from.daysUntil(to);

    this.logger.info({ totalDays }, 'Retrieving schedule for days');
    // Iterate over each day
    for (let i = 0; i <= totalDays; i++) {
      if (this.lifecycle?.stopping) break;
      // Create a new date by adding i days to the initial date
      const currentDate = from.addDays(i);

      this.logger.info({ currentDate, progress: `${i}/${totalDays}` }, 'Retrieving schedule for date');

      const j2w = await searcher.Search('JToW', currentDate);
      const w2j = await searcher.Search('WToJ', currentDate);
      if (!j2w.ok || !w2j.ok) {
        const e = !j2w.ok ? j2w.error : (w2j as { ok: false; error: SearchFailure }).error;
        this.logger.error({ reason: e.message }, 'Failed to retrieve schedule');
        // keep the usable prefix, but the walk is incomplete: report the failure with it
        return { rows: ret, failure: e };
      }
      {
        const j2wR = j2w.value.map(s => `${s.departure_time}:00`);
        const w2jR = w2j.value.map(s => `${s.departure_time}:00`);

        // KTMB answers "no trains" (not an error) for dates it has not
        // released yet. Stop there: storing them as empty would hide them from
        // the next run, which starts from the last date that has trains.
        if (j2wR.length === 0 && w2jR.length === 0) {
          // The first date can be today with every train already gone (late
          // at night): skip it rather than mistake it for the release edge.
          if (i === 0) {
            await this.sleep(this.config.delay);
            continue;
          }
          this.logger.info({ currentDate }, 'No trains yet; stopping at the release edge');
          break;
        }

        ret.push({
          date: currentDate,
          jToW: j2wR,
          wToJ: w2jR,
        });
      }
      await this.sleep(this.config.delay);
    }
    return { rows: ret };
  }

  private sleep(seconds: number): Promise<unknown> {
    return this.lifecycle ? this.lifecycle.sleep(seconds * 1000) : __(seconds);
  }
}

export { Populator };
export type { Walk };
