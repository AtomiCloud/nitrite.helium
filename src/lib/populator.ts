import type { Logger } from 'pino';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { RetrieveResult } from './interfaces.ts';
import type { PopulatorConfig } from '../config/populator.config.ts';
import { __ } from '../utility.ts';
import { ZincDate } from '../util/zinc_date.ts';

class Populator {
  constructor(
    private readonly config: PopulatorConfig,
    private readonly logger: Logger,
    private readonly builder: SearcherBuilder,
    private readonly zincDate: ZincDate = new ZincDate(),
  ) {}

  async Retrieve(from: Date, to: Date): Promise<RetrieveResult[]> {
    // Direct to KTMB with a spoofed X-Real-IP, like the live multi-watch
    // streams. The legacy proxy pool answers 407 for every proxy (Nov 2026),
    // and a failed date stops the walk, so a dead pool froze new dates.
    const searcher = await this.builder.BuildLoaded(undefined, true, false);

    const ret: RetrieveResult[] = [];

    // Calculate the number of days between the two dates
    const totalDays = this.zincDate.daysBetween(from, to);

    this.logger.info({ totalDays }, 'Retrieving schedule for days');
    // Iterate over each day
    for (let i = 0; i <= totalDays; i++) {
      // Create a new date by adding i days to the initial date
      const currentDate = this.zincDate.addDays(from, i);

      this.logger.info({ currentDate, progress: `${i}/${totalDays}` }, 'Retrieving schedule for date');

      try {
        const j2w = await searcher.Search('JToW', currentDate);
        const w2j = await searcher.Search('WToJ', currentDate);

        const j2wR = j2w.map(s => `${s.departure_time}:00`);
        const w2jR = w2j.map(s => `${s.departure_time}:00`);

        // KTMB answers "no trains" (not an error) for dates it has not
        // released yet. Stop there: storing them as empty would hide them from
        // the next run, which starts from the last date that has trains.
        if (j2wR.length === 0 && w2jR.length === 0) {
          // The first date can be today with every train already gone (late
          // at night): skip it rather than mistake it for the release edge.
          if (i === 0) {
            await __(this.config.delay);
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
      } catch (e) {
        this.logger.error({ error: e }, 'Failed to retrieve schedule');
        break;
      }
      await __(this.config.delay);
    }
    return ret;
  }
}

export { Populator };
