import type Redis from 'ioredis';

/** The key-value operations Helium needs (signalling + the release-boost coordination key). */
interface KeyValue {
  publish(channel: string, message: string): Promise<number>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
}

/**
 * Connects on first use, not at construction. Effectful commands pass their fixture-admission check BEFORE
 * any command is issued, so a refused (or dry) run never opens a connection to the key-value store.
 * (`enableOfflineQueue: false` means the client must be connected before the first command, hence the explicit connect.)
 */
class LazyKv implements KeyValue {
  #connecting?: Promise<void>;

  constructor(private readonly redis: Redis) {}

  /** True once a connection has been requested. */
  get opened(): boolean {
    return this.redis.status !== 'wait';
  }

  #ensure(): Promise<void> {
    if (this.redis.status !== 'wait') return this.#connecting ?? Promise.resolve();
    this.#connecting ??= this.redis.connect();
    return this.#connecting;
  }

  async publish(channel: string, message: string): Promise<number> {
    await this.#ensure();
    return this.redis.publish(channel, message);
  }

  async get(key: string): Promise<string | null> {
    await this.#ensure();
    return this.redis.get(key);
  }

  async set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown> {
    await this.#ensure();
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
