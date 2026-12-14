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

// Overlay shared NITRITE_AUTH__* env (same names as tin). Empty values ignored.
export const applyAuthEnv = (c: LogtoConfig, env: Record<string, string | undefined> = process.env): LogtoConfig => {
  const v = (k: string) => env[`NITRITE_AUTH__${k}`] || undefined;
  const out = { ...c };
  out.tokenEndpoint = v('TOKEN_ENDPOINT') ?? c.tokenEndpoint;
  out.clientId = v('CLIENT_ID') ?? c.clientId;
  out.clientSecret = v('CLIENT_SECRET') ?? c.clientSecret;
  out.resource = v('RESOURCE') ?? c.resource;
  out.scopes = v('SCOPES') ?? c.scopes;
  const t = Number(v('TIMEOUT_SECONDS'));
  if (v('TIMEOUT_SECONDS') && Number.isFinite(t) && t > 0) out.timeoutSeconds = t;
  return out;
};
