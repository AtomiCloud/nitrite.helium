type Closer = { name: string; close: () => Promise<unknown> };

interface LifecycleOptions {
  /** Max time to wait for in-flight work to finish after a stop request (rule: at most 5 s). */
  drainMs?: number;
  /** Max time for each closer (Redis quit, trace flush). */
  closeMs?: number;
  exit?: (code: number) => void;
  log?: (msg: string) => void;
}

const DRAIN_MS = 5_000;
const CLOSE_MS = 2_000;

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
    this.#exit = o.exit ?? ((c: number) => process.exit(c));
    this.#log = o.log ?? ((m: string) => console.log(m));
  }

  get signal(): AbortSignal {
    return this.#ac.signal;
  }

  get stopping(): boolean {
    return this.#ac.signal.aborted;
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
      this.#ac.abort();
      await bounded(
        Promise.race([Promise.allSettled([...this.#inflight]), this.#finished]),
        this.#drainMs,
      );
      for (const c of [...this.#closers].reverse()) {
        try {
          const r = await bounded(c.close(), this.#closeMs);
          if (r === 'timeout') this.#log(`shutdown: ${c.name} did not close within ${this.#closeMs}ms`);
        } catch (e) {
          this.#log(`shutdown: ${c.name} failed to close (${e instanceof Error ? e.name : 'error'})`);
        }
      }
      this.#exit(code);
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
