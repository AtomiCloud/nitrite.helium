import { isFixtureHost } from '../../util/hosts.ts';
import { IsNotEmpty, IsNumber, IsOptional, IsString, IsUrl } from 'class-validator';

export class LogtoConfig {
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  tokenEndpoint!: string;

  @IsString()
  clientId!: string;

  @IsString()
  clientSecret!: string;

  // RFC 8707 resource indicator (the zinc API audience)
  @IsString()
  @IsNotEmpty()
  resource!: string;

  // space-separated scopes
  @IsString()
  @IsOptional()
  scopes?: string;

  @IsOptional()
  @IsNumber()
  timeoutSeconds?: number;
}

// Overlay shared NITRITE_AUTH__* env (same names as tin).
// Optional-field rule: an unset string override (or an empty one, e.g. an optional Secret key that is blank)
// means "not supplied" and the configured value stays. TIMEOUT_SECONDS is different: if the variable is
// present at all it must be a valid number, so even an explicit empty value is an error, never a silent fallback.
export const MAX_TIMEOUT_S = 300;
const validTimeout = (t: number): boolean => Number.isFinite(t) && t > 0 && t <= MAX_TIMEOUT_S;

export const applyAuthEnv = (c: LogtoConfig, env: Record<string, string | undefined> = process.env): LogtoConfig => {
  const v = (k: string) => env[`NITRITE_AUTH__${k}`] || undefined;
  const out = { ...c };
  out.tokenEndpoint = v('TOKEN_ENDPOINT') ?? c.tokenEndpoint;
  out.clientId = v('CLIENT_ID') ?? c.clientId;
  out.clientSecret = v('CLIENT_SECRET') ?? c.clientSecret;
  out.resource = v('RESOURCE') ?? c.resource;
  out.scopes = v('SCOPES') ?? c.scopes;
  const raw = env.NITRITE_AUTH__TIMEOUT_SECONDS;
  if (raw !== undefined) {
    // explicitly supplied: a malformed value is an error, never a silent fallback
    const t = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : Number.NaN;
    if (!validTimeout(t)) throw new Error(`NITRITE_AUTH__TIMEOUT_SECONDS must be a number in (0, ${MAX_TIMEOUT_S}]`);
    out.timeoutSeconds = t;
  }
  return out;
};

/**
 * Validate the FINAL M2M binding (after the NITRITE_AUTH__* env overlay), before any network use.
 * Returns human-readable problems; empty when valid. Never includes secret values.
 */
export const validateLogtoBinding = (c: LogtoConfig): string[] => {
  const problems: string[] = [];
  try {
    const u = new URL(c.tokenEndpoint);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') problems.push('auth.logto.tokenEndpoint must be http(s)');
    else if (u.protocol === 'http:' && !isFixtureHost(u.hostname))
      problems.push('auth.logto.tokenEndpoint must be https outside local hosts');
    if (u.username || u.password) problems.push('auth.logto.tokenEndpoint must not contain credentials');
  } catch {
    problems.push('auth.logto.tokenEndpoint must be an absolute URL');
  }
  if (c.timeoutSeconds !== undefined && !validTimeout(c.timeoutSeconds))
    problems.push(`auth.logto.timeoutSeconds must be a number in (0, ${MAX_TIMEOUT_S}]`);
  if (!c.clientId?.trim() || !c.clientSecret?.trim())
    problems.push('auth.logto.clientId and clientSecret are required');
  try {
    const r = new URL(c.resource ?? '');
    if (r.hash) problems.push('auth.logto.resource must not contain a fragment');
    if (r.username || r.password) problems.push('auth.logto.resource must not contain credentials');
  } catch {
    problems.push('auth.logto.resource (the Zinc API audience) must be an absolute URI');
  }
  return problems;
};
