import * as cheerio from 'cheerio';
import type { TrainSchedule } from './interface.ts';

/** KTMB answered with a page/payload whose shape we do not recognise (expected when the vendor changes format). */
class VendorShapeError extends Error {
  constructor(
    readonly reason:
      | 'missing_station_data'
      | 'missing_search_data'
      | 'malformed_json'
      | 'malformed_envelope'
      | 'missing_row_fields',
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'VendorShapeError';
  }
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: VendorShapeError };
const good = <T>(value: T): Parsed<T> => ({ ok: true, value });
const bad = <T>(error: VendorShapeError): Parsed<T> => ({ ok: false, error });

interface MainPageToken {
  JBToken: string;
  WoodlandsToken: string;
  requestVerificationToken: string;
}

interface ProxyToken {
  searchData: string;
  formValidationCode: string;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Attribute values arrive HTML-encoded: KTMB (ASP.NET) writes the base64
// station tokens' `+` as `&#x2B;`. Sending them back undecoded makes KTMB
// answer "Error when retrieving station" (the old cheerio path decoded them).
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
    const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });

// Pull a hidden <input>'s value by id/name WITHOUT building a full DOM. Much
// cheaper than cheerio for the handful of tokens we extract from large pages
// (robust to attribute order and quote style within the tag).
const inputValue = (html: string, attr: 'id' | 'name', name: string): string | undefined => {
  const tag = html.match(new RegExp(`<input\\b[^>]*\\b${attr}=["']${escapeRegExp(name)}["'][^>]*>`, 'i'))?.[0];
  const raw = tag?.match(/\bvalue=["']([^"']*)["']/i)?.[1];
  return raw == null ? undefined : decodeEntities(raw);
};

const parseMainPage = (html: string): Parsed<MainPageToken> => {
  const from = inputValue(html, 'id', 'FromStationData');
  const to = inputValue(html, 'id', 'ToStationData');
  const token = inputValue(html, 'name', '__RequestVerificationToken');
  if (from == null || to == null || token == null)
    return bad(new VendorShapeError('missing_station_data', 'Unable to find from or to station'));
  return good({
    JBToken: from,
    WoodlandsToken: to,
    requestVerificationToken: token,
  });
};

const parseTripFormPage = (html: string): Parsed<ProxyToken> => {
  const searchData = inputValue(html, 'id', 'SearchData');
  const formValidationCode = inputValue(html, 'id', 'FormValidationCode');
  if (searchData == null || formValidationCode == null)
    return bad(new VendorShapeError('missing_search_data', 'Unable to find search data or form validation code'));
  return good({ searchData, formValidationCode });
};

type Column = 'train_service' | 'departure_time' | 'arrival_time' | 'available_seats' | 'min_fare';
const HEADERS: Record<string, Column> = {
  'Train service': 'train_service',
  Departure: 'departure_time',
  Arrival: 'arrival_time',
  'Available seats': 'available_seats',
  'Min. fare': 'min_fare',
};

/** Decode the `/ShuttleTrip/Trip` response: JSON envelope `{ data: string(html) }` then the trips table. */
const parseTripResponse = (text: string): Parsed<TrainSchedule[]> => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return bad(
      new VendorShapeError('malformed_json', 'KTMB trip response is not JSON', {
        cause: e,
      }),
    );
  }
  const html = typeof json === 'object' && json !== null ? (json as { data?: unknown }).data : undefined;
  if (typeof html !== 'string')
    return bad(new VendorShapeError('malformed_envelope', 'KTMB trip response has no html data field'));

  const $ = cheerio.load(html);
  const headerMappings: Record<number, Column> = {};
  $('.thead-train th').each((index, element) => {
    const col = HEADERS[$(element).text().trim()];
    if (col) headerMappings[index] = col;
  });

  const elements = $('.depart-trips tr');
  if (elements.length === 1) return good([]);

  const rows = elements
    .map((_i, element) => {
      const rowData: Partial<Record<Column, string>> = {};
      $(element)
        .find('td')
        .each((i, el) => {
          const key = headerMappings[i];
          if (key) rowData[key] = $(el).text().trim();
        });
      return [rowData];
    })
    .get() as Partial<Record<Column, string>>[];

  const out: TrainSchedule[] = [];
  for (const r of rows) {
    if (
      r.min_fare == null ||
      r.available_seats == null ||
      r.arrival_time == null ||
      r.departure_time == null ||
      r.train_service == null
    )
      return bad(
        new VendorShapeError(
          'missing_row_fields',
          'Unable to find min_fare, available_seats, arrival_time, departure_time, train_service',
        ),
      );
    out.push({
      train_service: r.train_service,
      departure_time: r.departure_time,
      arrival_time: r.arrival_time,
      available_seats: Number.parseInt(r.available_seats, 10),
      min_fare: r.min_fare,
    });
  }
  return good(out);
};

export { VendorShapeError, parseMainPage, parseTripFormPage, parseTripResponse, inputValue, decodeEntities };
export type { Parsed, MainPageToken, ProxyToken };
