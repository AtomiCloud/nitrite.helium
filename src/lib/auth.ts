import type { Auth } from './interfaces.ts';
import type { LogtoConfig } from '../config/auth/logto.config.ts';

const SKEW_MS = 30_000;
const DEFAULT_TIMEOUT_S = 10;
const DEFAULT_SCOPE = 'tin';
const OAUTH_ERROR_CODES = new Set([
  'invalid_request',
  'invalid_client',
  'invalid_grant',
  'unauthorized_client',
  'unsupported_grant_type',
  'invalid_scope',
]);

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * OAuth2 client_credentials against Logto: Basic client auth, `resource` + `scope`.
 * Token is cached until 30s before expiry; concurrent callers share one in-flight
 * request; failures are not cached. Errors never contain the secret or token.
 */
class LogtoAuth implements Auth {
  #token?: string;
  #expMs = 0;
  #inflight?: Promise<string>;

  constructor(
    private readonly config: LogtoConfig,
    private readonly fetchFn: Fetch = (u, i) => fetch(u, i),
    private readonly now: () => number = () => Date.now(),
  ) {
    if (!config.tokenEndpoint) throw new Error('auth.logto.tokenEndpoint is required');
    if (!config.clientId || !config.clientSecret) throw new Error('auth.logto.clientId and clientSecret are required');
  }

  async Token(): Promise<string> {
    if (this.#token && this.now() < this.#expMs) return this.#token;
    this.#inflight ??= this.refresh().finally(() => {
      this.#inflight = undefined;
    });
    return this.#inflight;
  }

  private async refresh(): Promise<string> {
    const c = this.config;
    const body = new URLSearchParams({ grant_type: 'client_credentials' });
    body.set('scope', c.scopes?.trim() || DEFAULT_SCOPE);
    if (c.resource) body.set('resource', c.resource);
    const basic = Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.clientSecret)}`).toString(
      'base64',
    );
    const timeoutMs = (c.timeoutSeconds && c.timeoutSeconds > 0 ? c.timeoutSeconds : DEFAULT_TIMEOUT_S) * 1000;

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const issuedAtMs = this.now();
    let text: string;
    let res: Response;
    try {
      res = await this.fetchFn(c.tokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          Authorization: `Basic ${basic}`,
        },
        body: body.toString(),
        signal: ac.signal,
      });
      text = await res.text();
    } catch (e) {
      const name = e instanceof Error ? e.name : 'Error';
      throw new Error(`logto token request failed (${ac.signal.aborted ? 'timeout' : name})`);
    } finally {
      clearTimeout(timer);
    }
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON body; ignore content (could echo secrets)
    }
    if (!res.ok) {
      const err = typeof json.error === 'string' && OAUTH_ERROR_CODES.has(json.error) ? json.error : '';
      throw new Error(`logto token endpoint returned status ${res.status}${err ? ` (${err})` : ''}`);
    }
    const token = json.access_token;
    const ttl = Number(json.expires_in);
    if (typeof token !== 'string' || !token) throw new Error('logto token response has no access_token');
    if (typeof json.token_type === 'string' && json.token_type.toLowerCase() !== 'bearer')
      throw new Error('logto token response has unsupported token_type');
    if (!Number.isFinite(ttl) || ttl <= 0) throw new Error('logto token response has no valid expires_in');

    this.#token = token;
    this.#expMs = issuedAtMs + ttl * 1000 - SKEW_MS;
    return token;
  }
}

export { LogtoAuth };
