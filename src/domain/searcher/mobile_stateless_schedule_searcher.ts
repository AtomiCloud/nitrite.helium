import type { PlainDate } from '../../util/plain_date.ts';
import type { From, IScheduleSearcher, TrainSchedule } from '../interface.ts';
import type { MobileSearchCore, StationMap } from '../mobile_search_core.ts';
import { andThen, ok, type SearchResult } from '../search_result.ts';

/**
 * Mobile, stateless: every poll runs Search then Trip. Stations rarely change,
 * so they are fetched once and memoised on the instance.
 */
class MobileStatelessScheduleSearcher implements IScheduleSearcher {
  #stations?: StationMap;

  constructor(
    private readonly core: MobileSearchCore,
    private readonly userData: string,
    private readonly proxy?: string,
    private readonly spoofIp = false,
  ) {}

  async #stationMap(): Promise<SearchResult<StationMap>> {
    if (this.#stations != null) return ok(this.#stations);
    const s = await this.core.stations(this.userData, this.proxy, this.spoofIp);
    if (s.ok) this.#stations = s.value;
    return s;
  }

  async Search(from: From, date: PlainDate): Promise<SearchResult<TrainSchedule[]>> {
    return andThen(this.#stationMap(), stations =>
      andThen(this.core.search(this.userData, from, date, stations, this.proxy, this.spoofIp), searchData =>
        this.core.trip(this.userData, date, searchData, this.proxy, this.spoofIp),
      ),
    );
  }
}

export { MobileStatelessScheduleSearcher };
