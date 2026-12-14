import 'reflect-metadata'; // decorator type metadata must exist before the class is defined (Map conversion)
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Key-value (signalling / coordination) client. Helium has no cache reads: it publishes schedule
 * events and coordinates the release-boost key, so these are NOT the 50 ms cache-accelerator budgets
 * (cache-and-drain §1); the client is still fail-fast (no retries, no offline queue).
 */
export class KeyValueConfig {
  @IsString({
    each: true,
  })
  endpoints!: Map<string, string>;

  @IsOptional()
  @IsBoolean()
  tls?: boolean;

  @IsString()
  password!: string;

  @IsOptional()
  @IsString()
  keyPrefix?: string;

  @IsBoolean()
  autoResubscribe!: boolean;

  @IsInt()
  @IsPositive()
  connectTimeout!: number;

  @IsInt()
  @IsPositive()
  commandTimeout!: number;

  @IsBoolean()
  enableAutoPipelining!: boolean;

  @IsBoolean()
  readOnly!: boolean;
}

const ENDPOINT = /^([^\s:/]+):(\d{1,5})$/;

/** Parse `host:port` (port 1-65535). */
export const parseEndpoint = (s: string | undefined): { host: string; port: number } | undefined => {
  const m = s === undefined ? null : ENDPOINT.exec(s);
  if (!m) return undefined;
  const port = Number.parseInt(m[2], 10);
  return port >= 1 && port <= 65535 ? { host: m[1], port } : undefined;
};

/** The composed kv map must hold a usable `live` client: endpoint 0 as host:port. */
@ValidatorConstraint({ name: 'liveKv', async: false })
export class LiveKvPresent implements ValidatorConstraintInterface {
  validate(v: unknown): boolean {
    if (!(v instanceof Map)) return false;
    const live = v.get('live') as KeyValueConfig | undefined;
    return live != null && parseEndpoint(live.endpoints?.get('0')) !== undefined;
  }

  defaultMessage(): string {
    return 'kv.live.endpoints.0 is required and must be host:port (1-65535)';
  }
}
