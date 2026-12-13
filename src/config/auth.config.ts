import { ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { LogtoConfig } from './auth/logto.config';

export class AuthConfig {
  @ValidateNested()
  @Type(() => LogtoConfig)
  logto!: LogtoConfig;
}
