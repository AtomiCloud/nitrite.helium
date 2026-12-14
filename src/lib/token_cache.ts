/** Storage + single-flight coordination for a bearer token (keeps the auth policy service stateless). */
interface TokenCache {
  /** Cached token that is still valid at `nowMs`, if any. */
  get(nowMs: number): string | undefined;
  put(token: string, expiresAtMs: number): void;
  /** Run `fetch` once for all concurrent callers; the in-flight slot is released on settle (failures are not cached). */
  coalesce(fetch: () => Promise<string>): Promise<string>;
}

class InMemoryTokenCache implements TokenCache {
  #token?: string;
  #expMs = 0;
  #inflight?: Promise<string>;

  get(nowMs: number): string | undefined {
    return this.#token && nowMs < this.#expMs ? this.#token : undefined;
  }

  put(token: string, expiresAtMs: number): void {
    this.#token = token;
    this.#expMs = expiresAtMs;
  }

  coalesce(fetch: () => Promise<string>): Promise<string> {
    this.#inflight ??= fetch().finally(() => {
      this.#inflight = undefined;
    });
    return this.#inflight;
  }
}

export { InMemoryTokenCache };
export type { TokenCache };
