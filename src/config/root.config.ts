import { IsDefined, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AppConfig } from './app.config';
import { OtelConfig } from './otel.config';
import { KeyValueConfig } from './kv.config';
import { AuthConfig } from './auth.config';
import { ErrorPortalConfig } from './error_portal.config';
import { ZincConfig } from './zinc.config';

export class RootConfig {
  @ValidateNested()
  @Type(() => AppConfig)
  app!: AppConfig;

  @ValidateNested()
  @Type(() => AuthConfig)
  auth!: AuthConfig;

  @IsDefined()
  @ValidateNested()
  @Type(() => ErrorPortalConfig)
  errorPortal!: ErrorPortalConfig;

  @ValidateNested()
  @Type(() => OtelConfig)
  otel!: OtelConfig;

  @ValidateNested()
  @Type(() => ZincConfig)
  zinc!: ZincConfig;

  @ValidateNested({
    each: true,
  })
  @Type(() => KeyValueConfig)
  kv!: Map<string, KeyValueConfig>;
}
