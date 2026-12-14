import type { PlainDate } from '../util/plain_date.ts';
import fetchCookie from 'fetch-cookie';
import type { Logger } from 'pino';
import { stringify } from 'node:querystring';
import type { SearcherConfig } from '../config/searcher.config.ts';
import type { From, TrainSchedule } from './interface.ts';
import { randomIp } from '../util/random_ip.ts';
import {
  type MainPageToken,
  type ProxyToken,
  parseMainPage,
  parseTripFormPage,
  parseTripResponse,
} from './vendor_parse.ts';
import { andThen, attempt, type SearchResult } from './search_result.ts';

/** Origin the web (HTML) searchers talk to; hard-coded in this module, so fixture-only admission must treat it as real. */
export const KTMB_WEB_ORIGIN = 'https://shuttleonline.ktmb.com.my';

// Optional X-Real-IP header (rotates KTMB's rate-limit bucket when spoofing).
const realIp = (spoofIp: boolean): Record<string, string> => (spoofIp ? { 'X-Real-IP': randomIp() } : {});

// A cookie-jar-bound fetch. Each web polling session gets its own (see
// SearchCore.newSession) so concurrent streams don't clobber each other's
// antiforgery/session cookies in a shared jar.
const f = fetchCookie(fetch);
type Fetcher = typeof f;

const htmlHeaders = {
  accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'content-type': 'application/x-www-form-urlencoded',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-user': '?1',
  'upgrade-insecure-requests': '1',
};

const jsonHeaders = {
  accept: 'application/json, text/javascript, */*; q=0.01',
  'content-type': 'application/json',
  'x-requested-with': 'XMLHttpRequest',
  'sec-fetch-dest': 'empty',
  'sec-fetch-mode': 'cors',
};

const defaultHeaders = {
  'accept-language': 'en-US,en;q=0.9',
  'cache-control': 'no-cache',

  pragma: 'no-cache',
  'sec-ch-ua': '"Chromium";v="119", "Not?A_Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',

  'sec-fetch-site': 'same-origin',

  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const JB_STATION_ID = 'JB SENTRAL';
const WOODLANDS_STATION_ID = 'WOODLANDS CIQ';

class SearchCore {
  #config: SearcherConfig;
  #logger: Logger;

  constructor(config: SearcherConfig, logger: Logger) {
    this.#config = config;
    this.#logger = logger;
  }

  get proxy(): string | undefined {
    const p = this.#config.proxy;
    if (p == null) return undefined;
    const arr = p.split(';');
    const randomIndex = Math.floor(Math.random() * arr.length);
    return arr[randomIndex];
  }

  // Fresh isolated cookie jar for one web polling session. Pass it through the
  // main-page → post → trip calls so each stream keeps its own session.
  newSession(): Fetcher {
    return fetchCookie(fetch);
  }

  async mainKTMBPage(proxy?: string, spoofIp = false, fetcher: Fetcher = f): Promise<SearchResult<MainPageToken>> {
    const referer = 'https://online.ktmb.com.my/';
    const init = {
      headers: {
        ...defaultHeaders,
        ...htmlHeaders,
        Referer: referer,
        ...realIp(spoofIp),
      },
      proxy,
      method: 'GET',
    };
    const body = await attempt(
      async () => (await fetcher(`${KTMB_WEB_ORIGIN}/Home/Shuttle`, init)).text(),
      'KTMB main page',
    );

    return andThen(body, text => parseMainPage(text));
  }

  async proxyKTMBPost(
    from: From,
    date: PlainDate,
    jbToken: string,
    woodlandToken: string,
    requestVerificationToken: string,
    proxy?: string,
    spoofIp = false,
    fetcher: Fetcher = f,
  ): Promise<SearchResult<ProxyToken>> {
    const d = date.web();

    const referer = `${KTMB_WEB_ORIGIN}/Home/Shuttle`;

    const [FromStationData, ToStationData, FromStationId, ToStationId] =
      from === 'JToW'
        ? [jbToken, woodlandToken, JB_STATION_ID, WOODLANDS_STATION_ID]
        : [woodlandToken, jbToken, WOODLANDS_STATION_ID, JB_STATION_ID];

    const queryParams = {
      FromStationData,
      ToStationData,
      FromStationId,
      ToStationId,
      OnwardDate: d,
      ReturnDate: '',
      PassengerCount: 1,
      __RequestVerificationToken: requestVerificationToken,
    };

    const init = {
      headers: {
        ...htmlHeaders,
        ...defaultHeaders,
        Referer: referer,
        ...realIp(spoofIp),
      },
      proxy,
      body: stringify(queryParams),
      method: 'POST',
    };

    const body = await attempt(
      async () => (await fetcher(`${KTMB_WEB_ORIGIN}/ShuttleTrip`, init)).text(),
      'KTMB trip form',
    );
    return andThen(body, t => parseTripFormPage(t));
  }

  async getData(
    token: string,
    searchData: string,
    formValidation: string,
    date: PlainDate,
    proxy?: string,
    spoofIp = false,
    fetcher: Fetcher = f,
  ): Promise<SearchResult<TrainSchedule[]>> {
    const DepartDate = date.iso();

    const referer = `${KTMB_WEB_ORIGIN}/ShuttleTrip`;

    const init = {
      headers: {
        ...jsonHeaders,
        ...defaultHeaders,
        RequestVerificationToken: token,
        Referer: referer,
        ...realIp(spoofIp),
      },
      proxy,
      body: JSON.stringify({
        SearchData: searchData,
        FormValidationCode: formValidation,
        DepartDate,
        IsReturn: false,
        BookingTripSequenceNo: 1,
      }),
      method: 'POST',
    };

    const body = await attempt(
      async () => (await fetcher(`${KTMB_WEB_ORIGIN}/ShuttleTrip/Trip`, init)).text(),
      'KTMB trips',
    );
    const parsed = await andThen(body, text => parseTripResponse(text));
    if (!parsed.ok) this.#logger.error({ reason: parsed.error.message }, 'Unexpected response from KTMB');
    return parsed;
  }
}

export { type MainPageToken, type ProxyToken, type Fetcher, SearchCore };
