import type { PlainDate } from '../../util/plain_date.ts';
import type { SearchCore } from '../search_core.ts';
import type { MobileSearchCore } from '../mobile_search_core.ts';
import type { From, IFixedScheduleSearcher, IScheduleSearcher, StreamSpec } from '../interface.ts';
import { StatelessScheduleSearcher } from './stateless_schedule_searcher.ts';
import { LoadedScheduleSearcher } from './loaded_schedule_searcher.ts';
import { FixedScheduleSearcher } from './fixed_schedule_searcher.ts';
import { MobileStatelessScheduleSearcher } from './mobile_stateless_schedule_searcher.ts';
import { MobileHeldScheduleSearcher } from './mobile_held_schedule_searcher.ts';
import { UpstreamFailure, andThen, fail, ok, type SearchResult } from '../search_result.ts';

class SearcherBuilder {
  constructor(
    private readonly searchCore: SearchCore,
    private readonly mobileCore: MobileSearchCore,
  ) {}

  // Resolve a stream spec's `proxy` field to a concrete proxy URL (or undefined
  // = direct). String => that proxy; true => a random pick from the config pool.
  #resolveProxy(p?: string | boolean): string | undefined {
    if (typeof p === 'string') return p;
    if (p === true) return this.searchCore.proxy;
    return undefined;
  }

  async BuildStateless(): Promise<IScheduleSearcher> {
    // Legacy path (watch): random proxy from the config pool, per poll.
    return new StatelessScheduleSearcher(this.searchCore, undefined, false, true);
  }

  async BuildLoaded(proxy?: string, spoofIp = false, usePool = true): Promise<SearchResult<IScheduleSearcher>> {
    const mainProxy = proxy ?? (usePool ? this.searchCore.proxy : undefined);
    const session = this.searchCore.newSession();
    return andThen(
      this.searchCore.mainKTMBPage(mainProxy, spoofIp, session),
      (token): SearchResult<IScheduleSearcher> =>
        ok(new LoadedScheduleSearcher(this.searchCore, token, proxy, spoofIp, usePool, session)),
    );
  }

  async BuildFixed(from: From, d: PlainDate): Promise<SearchResult<IFixedScheduleSearcher>> {
    const netProxy = this.searchCore.proxy;
    const session = this.searchCore.newSession();
    return andThen(this.searchCore.mainKTMBPage(netProxy, false, session), main =>
      andThen(
        this.searchCore.proxyKTMBPost(
          from,
          d,
          main.JBToken,
          main.WoodlandsToken,
          main.requestVerificationToken,
          netProxy,
          false,
          session,
        ),
        (proxy): SearchResult<IFixedScheduleSearcher> =>
          ok(new FixedScheduleSearcher(this.searchCore, main, proxy, d, netProxy, session)),
      ),
    );
  }

  // Build the searcher for one row of the deterministic stream table.
  async BuildForStream(spec: StreamSpec): Promise<SearchResult<IScheduleSearcher>> {
    const spoof = spec.spoofIp ?? false;
    const proxy = this.#resolveProxy(spec.proxy);

    if (spec.mode === 'mobile') {
      if (spec.token == null || spec.token.length === 0)
        return fail(new UpstreamFailure('misconfigured', 'mobile stream requires a token (userData)'));
      return ok(
        spec.type === 'held'
          ? new MobileHeldScheduleSearcher(this.mobileCore, spec.token, proxy, spoof)
          : new MobileStatelessScheduleSearcher(this.mobileCore, spec.token, proxy, spoof),
      );
    }

    return spec.type === 'held'
      ? this.BuildLoaded(proxy, spoof, false)
      : ok(new StatelessScheduleSearcher(this.searchCore, proxy, spoof, false));
  }
}

export { SearcherBuilder };
