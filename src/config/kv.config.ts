import { IsBoolean, IsInt, IsOptional, IsPositive, IsString } from 'class-validator';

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
