/** What a batch job tells the composition root. `ok:false` => nonzero exit through cleanup. */
type JobOutcome = { ok: true; interrupted?: boolean } | { ok: false; reason: string };

const done: JobOutcome = { ok: true };
const interrupted: JobOutcome = { ok: true, interrupted: true };
const failed = (reason: string): JobOutcome => ({ ok: false, reason });

export { done, interrupted, failed };
export type { JobOutcome };
