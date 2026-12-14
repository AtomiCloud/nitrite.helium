type Closer = { name: string; close: () => Promise<unknown> };

interface LifecycleOptions {
  /** Max time to wait for in-flight work to finish after a stop request (rule: at most 5 s). */
  drainMs?: number;
  /** Max time for each closer (Redis quit, trace flush), further capped by the overall deadline. */
  closeMs?: number;
  /** One deadline for the whole shutdown (drain + all closers). Must sit inside the pod grace minus preStop (18 s - 3 s). */
  totalMs?: number;
  exit?: (code: number) => void;
  log?: (msg: string) => void;
}

const DRAIN_MS = 5_000;
const CLOSE_MS = 2_000;
const TOTAL_MS = 12_000;

const bounded = <T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<'timeout'>(res => {
    timer = setTimeout(() => res('timeout'), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
};

/**
 * Owns process shutdown for the CronJob CLI: stop new work (abort signal), wait a bounded
 * time for in-flight work, close Redis, flush traces, then exit.
 * (The HTTP-only `Connection: close` step does not apply to a job.)
 */
class Lifecycle {
  readonly #ac = new AbortController();
  readonly #closers: Closer[] = [];
  readonly #inflight = new Set<Promise<unknown>>();
  readonly #drainMs: number;
  readonly #closeMs: number;
  readonly #totalMs: number;
  readonly #stopHooks: (() => void)[] = [];
  readonly #exit: (code: number) => void;
  readonly #log: (msg: string) => void;
  #shutdown?: Promise<void>;
  #finish!: () => void;
  readonly #finished = new Promise<void>(res => {
    this.#finish = res;
  });

  constructor(o: LifecycleOptions = {}) {
    this.#drainMs = o.drainMs ?? DRAIN_MS;
    this.#closeMs = o.closeMs ?? CLOSE_MS;
    this.#totalMs = o.totalMs ?? TOTAL_MS;
    this.#exit = o.exit ?? ((c: number) => process.exit(c));
    this.#log = o.log ?? ((m: string) => console.log(m));
  }

  get signal(): AbortSignal {
    return this.#ac.signal;
  }

  get stopping(): boolean {
    return this.#ac.signal.aborted;
  }

  /** Runs synchronously the moment a stop begins (e.g. mark the pod unready so no new work is routed to it). */
  onStop(hook: () => void): void {
    this.#stopHooks.push(hook);
  }

  /** Closers run in reverse registration order (register Redis before telemetry). */
  onClose(name: string, close: () => Promise<unknown>): void {
    this.#closers.push({ name, close });
  }

  /** Track an in-flight operation so a stop request waits (bounded) for it. */
  track<T>(p: Promise<T>): Promise<T> {
    this.#inflight.add(p);
    const done = () => this.#inflight.delete(p);
    p.then(done, done);
    return p;
  }

  /** Sleep that returns early when a stop is requested. */
  sleep(ms: number): Promise<void> {
    if (this.stopping) return Promise.resolve();
    return new Promise<void>(resolve => {
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.#ac.signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      this.#ac.signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /** Stop new work, drain in-flight work (bounded), run closers (bounded), exit. Idempotent. */
  shutdown(code = 0): Promise<void> {
    this.#shutdown ??= (async () => {
      const deadline = Date.now() + this.#totalMs;
      const left = () => Math.max(0, deadline - Date.now());
      let timedOut = false;
      this.#ac.abort();
      for (const h of this.#stopHooks) {
        try {
          h();
        } catch {
          // a failing hook must not block shutdown
        }
      }
      const drained = await bounded(
        Promise.race([Promise.allSettled([...this.#inflight]), this.#finished]),
        Math.min(this.#drainMs, left()),
      );
      if (drained === 'timeout') {
        timedOut = true;
        this.#log('shutdown: in-flight work did not finish within the drain budget');
      }
      for (const c of [...this.#closers].reverse()) {
        const budget = Math.min(this.#closeMs, left());
        try {
          const r = await bounded(c.close(), budget);
          if (r === 'timeout') {
            timedOut = true;
            this.#log(`shutdown: ${c.name} did not close within ${budget}ms`);
          }
        } catch (e) {
          timedOut = true;
          this.#log(`shutdown: ${c.name} failed to close (${e instanceof Error ? e.name : 'error'})`);
        }
      }
      // A shutdown that had to abandon work is not a clean exit.
      this.#exit(timedOut && code === 0 ? 1 : code);
    })();
    return this.#shutdown;
  }

  /** Normal end of a command: the command's own work is done, so don't wait for it. */
  exit(code = 0): Promise<void> {
    this.#finish();
    return this.shutdown(code);
  }

  /** Install SIGTERM/SIGINT handlers owned by the entry point. */
  install(proc: Pick<NodeJS.Process, 'on'> = process): void {
    for (const s of ['SIGTERM', 'SIGINT'] as const) {
      proc.on(s, () => {
        this.#log(`received ${s}, shutting down`);
        void this.shutdown(0);
      });
    }
  }
}

export { Lifecycle };
export type { LifecycleOptions };
