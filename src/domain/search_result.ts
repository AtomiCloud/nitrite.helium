import type { VendorShapeError } from './vendor_parse.ts';

/** The call to the vendor failed before/instead of a recognisable answer (network, timeout, HTTP-level, vendor-reported error). */
class UpstreamFailure {
  constructor(
    readonly kind: 'transport' | 'vendor_rejected' | 'misconfigured',
    readonly message: string,
    readonly cause?: unknown,
  ) {}
}

type SearchFailure = VendorShapeError | UpstreamFailure;

/** Expected failures travel as values; only programming errors throw. */
type SearchResult<T> = { ok: true; value: T } | { ok: false; error: SearchFailure };

const ok = <T>(value: T): SearchResult<T> => ({ ok: true, value });
const fail = <T>(error: SearchFailure): SearchResult<T> => ({
  ok: false,
  error,
});

/** Run I/O that may reject (network, abort) and return the rejection as a typed value. */
const attempt = async <T>(f: () => Promise<T>, what: string): Promise<SearchResult<T>> => {
  try {
    return ok(await f());
  } catch (e) {
    return fail(new UpstreamFailure('transport', `${what} failed (${e instanceof Error ? e.name : 'error'})`, e));
  }
};

/** Sequence two fallible steps. */
const andThen = async <A, B>(
  a: SearchResult<A> | Promise<SearchResult<A>>,
  f: (v: A) => Promise<SearchResult<B>> | SearchResult<B>,
): Promise<SearchResult<B>> => {
  const r = await a;
  return r.ok ? f(r.value) : fail<B>(r.error);
};

const describeFailure = (e: SearchFailure): string => e.message;

export { UpstreamFailure, ok, fail, attempt, andThen, describeFailure };
export type { SearchFailure, SearchResult };
