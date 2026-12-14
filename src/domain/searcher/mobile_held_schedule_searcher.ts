import type { PlainDate } from '../../util/plain_date.ts';
import type { From, IScheduleSearcher, TrainSchedule } from '../interface.ts';
import type { MobileSearchCore, StationMap } from '../mobile_search_core.ts';
import { andThen, ok, type SearchResult } from '../search_result.ts';

/**
 * Mobile, held: cache `searchData` per route+date and make the steady-state
 * poll a single Trip call. When Trip fails (stale `searchData`), refresh once
 * via Search and retry.
 */
class MobileHeldScheduleSearcher implements IScheduleSearcher {
  #stations?: StationMap;
  #searchData = new Map<string, string>();

  constructor(
    private readonly core: MobileSearchCore,
    private readonly userData: string,
    private readonly proxy?: string,
    private readonly spoofIp = false,
  ) {}

  async Search(from: From, date: PlainDate): Promise<SearchResult<TrainSchedule[]>> {
    const key = `${from}:${date.iso()}`;
    const cached = this.#searchData.get(key);
    const searchData = cached != null ? ok(cached) : await this.#refresh(from, date, key);

    const first = await andThen(searchData, sd => this.core.trip(this.userData, date, sd, this.proxy, this.spoofIp));
    if (first.ok || cached == null) return first;

    // Most likely a stale searchData — refresh once and retry.
    return andThen(this.#refresh(from, date, key), sd =>
      this.core.trip(this.userData, date, sd, this.proxy, this.spoofIp),
    );
  }

  async #refresh(from: From, date: PlainDate, key: string): Promise<SearchResult<string>> {
    const stations = await this.#stationMap();
    return andThen(stations, async s => {
      const r = await this.core.search(this.userData, from, date, s, this.proxy, this.spoofIp);
      if (r.ok) this.#searchData.set(key, r.value);
      return r;
    });
  }

  async #stationMap(): Promise<SearchResult<StationMap>> {
    if (this.#stations != null) return ok(this.#stations);
    const s = await this.core.stations(this.userData, this.proxy, this.spoofIp);
    if (s.ok) this.#stations = s.value;
    return s;
  }
}

export { MobileHeldScheduleSearcher };
