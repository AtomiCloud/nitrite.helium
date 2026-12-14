import type { ProblemDetails } from './problem_details.ts';

/** A non-secret reference to an upstream failure: enough to find it in the provider's records. */
interface UpstreamRef {
  status: number;
  type: string;
  title: string;
  traceId: string;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

/**
 * Client-boundary decoder for an upstream Problem. Strict about field types (not just presence):
 * anything that is not a well-formed Problem is `undefined` and gets treated as an unknown failure.
 */
const decodeProblemDetails = (v: unknown): ProblemDetails | undefined => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!isStr(o.type) || !isStr(o.title) || !isStr(o.detail)) return undefined;
  if (typeof o.status !== 'number' || !Number.isInteger(o.status) || o.status < 100 || o.status > 599) return undefined;
  if (o.traceId !== undefined && !isStr(o.traceId)) return undefined;
  if (o.data !== undefined && (typeof o.data !== 'object' || o.data === null)) return undefined;
  return o as unknown as ProblemDetails;
};

/** Reduce a Problem to a reference that is safe to keep and log (no detail/data payload). */
const toUpstreamRef = (p: ProblemDetails): UpstreamRef => ({
  status: p.status,
  type: p.type,
  title: p.title,
  traceId: typeof p.traceId === 'string' ? p.traceId : '',
});

export { decodeProblemDetails, toUpstreamRef };
export type { UpstreamRef };
