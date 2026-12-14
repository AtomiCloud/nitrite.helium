import type { PlainDate } from '../util/plain_date.ts';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import { andThen, type SearchResult } from '../domain/search_result.ts';

class Get {
  constructor(private readonly builder: SearcherBuilder) {}

  async Get(d: PlainDate, f: 'JToW' | 'WToJ'): Promise<SearchResult<[string, number][]>> {
    const a = await this.builder.BuildFixed(f, d);
    const sch = await andThen(a, searcher => searcher.Search());
    return sch.ok
      ? {
          ok: true,
          value: sch.value.map((s): [string, number] => [s.departure_time, s.available_seats]),
        }
      : sch;
  }
}

export { Get };
