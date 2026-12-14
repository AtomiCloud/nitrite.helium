import type Redis from 'ioredis';

/**
 * The key-value operations Helium needs (signalling + the release-boost coordination key).
 * `null` from `publish`/`set` means the command was NOT sent because a stop was pending when the
 * transport command was about to start (after any connection wait).
 */
interface KeyValue {
  publish(channel: string, message: string): Promise<number | null>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown | null>;
}

/**
 * Connects on first use, not at construction. Effectful commands pass their fixture-admission check BEFORE
 * any command is issued, so a refused (or dry) run never opens a connection to the key-value store.
 * (`enableOfflineQueue: false` means the client must be connected before the first command, hence the explicit connect.)
 *
 * - Only an in-flight connection attempt is shared; once it settles (success or failure) later commands use the
 *   client's CURRENT state, so a failed first connect never poisons the wrapper and a recovered client works.
 * - Write admission (`canSend`) is checked at the point the transport command starts, i.e. after the connection
 *   wait, so a stop that arrives while connecting prevents the write.
 */
class LazyKv implements KeyValue {
  #connecting?: Promise<void>;
  #lastRestart = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly redis: Redis,
    private readonly canSend: () => boolean = () => true,
    /** Minimum time between restarts of a client that ended (terminal state). */
    private readonly restartMs: number = 2_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** True once a connection has been requested. */
  get opened(): boolean {
    return this.redis.status !== 'wait';
  }

  #ensure(): Promise<void> {
    const s = this.redis.status;
    if (s === 'ready') return Promise.resolve();
    if (this.#connecting) return this.#connecting;
    // The driver owns recovery: while it is connecting or has a reconnect scheduled (`connect`, `connecting`,
    // `reconnecting`, `close`) we never call connect() (that would bypass its backoff and hold each poll on a
    // fresh attempt). The command is issued as-is and fails fast (no offline queue) if the stream is down.
    if (s !== 'wait' && s !== 'end') return Promise.resolve();
    // `wait` = first use. `end` = terminal (retries exhausted): a bounded restart, at most once per restartMs.
    if (s === 'end') {
      const t = this.now();
      if (t - this.#lastRestart < this.restartMs) return Promise.reject(new Error('kv unavailable (restart backoff)'));
      this.#lastRestart = t;
    }
    const attempt = this.redis.connect().finally(() => {
      this.#connecting = undefined;
    });
    this.#connecting = attempt;
    return attempt;
  }

  async publish(channel: string, message: string): Promise<number | null> {
    await this.#ensure();
    if (!this.canSend()) return null;
    return this.redis.publish(channel, message);
  }

  async get(key: string): Promise<string | null> {
    await this.#ensure();
    return this.redis.get(key);
  }

  async set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown | null> {
    await this.#ensure();
    if (!this.canSend()) return null;
    return this.redis.set(key, value, mode, seconds);
  }

  /** Close: a never-opened client has nothing to QUIT. */
  async close(): Promise<unknown> {
    if (this.redis.status === 'wait') {
      this.redis.disconnect();
      return undefined;
    }
    return this.redis.quit();
  }
}

export { LazyKv };
export type { KeyValue };
