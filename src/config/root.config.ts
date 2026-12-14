import { IsDefined, Validate, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AppConfig } from './app.config';
import { OtelConfig } from './otel.config';
import { KeyValueConfig, LiveKvPresent } from './kv.config';
import { AuthConfig } from './auth.config';
import { ErrorPortalConfig, PortalSchemeForLandscape } from './error_portal.config';
import { ZincConfig } from './zinc.config';

export class RootConfig {
  @ValidateNested()
  @Type(() => AppConfig)
  app!: AppConfig;

  @ValidateNested()
  @Type(() => AuthConfig)
  auth!: AuthConfig;

  @IsDefined()
  @Validate(PortalSchemeForLandscape)
  @ValidateNested()
  @Type(() => ErrorPortalConfig)
  errorPortal!: ErrorPortalConfig;

  @ValidateNested()
  @Type(() => OtelConfig)
  otel!: OtelConfig;

  @ValidateNested()
  @Type(() => ZincConfig)
  zinc!: ZincConfig;

  @IsDefined()
  @Validate(LiveKvPresent)
  @ValidateNested({
    each: true,
  })
  @Type(() => KeyValueConfig)
  kv!: Map<string, KeyValueConfig>;
}
