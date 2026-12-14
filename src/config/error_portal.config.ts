import {
  IsString,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { LOCAL_LANDSCAPE } from '../lib/effect_policy.ts';

/**
 * The error portal's public origin (diene-corpus concepts/errors-and-problems.md §3): `https://host[:port]`,
 * plain `http://` only for a local landscape, and NO path, query or fragment (clients classify by the seven
 * `/docs/...` path segments). Missing or invalid => the service fails at start; there is no default.
 */
@ValidatorConstraint({ name: 'portalOrigin', async: false })
class PortalOrigin implements ValidatorConstraintInterface {
  validate(v: unknown): boolean {
    if (typeof v !== 'string') return false;
    if (!/^https?:\/\/[^\s/?#]+$/i.test(v)) return false; // origin only: no path (not even "/"), query or fragment
    try {
      const u = new URL(v);
      return u.host !== '' && u.username === '' && u.password === '' && !v.includes('@');
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'errorPortal.url must be an origin (https://host[:port]) with no path, query or fragment';
  }
}

export class ErrorPortalConfig {
  @IsString()
  @Validate(PortalOrigin)
  url!: string;
}

/**
 * Cross-field check against the merged landscape: plain `http://` is only allowed in the local
 * landscape; every serving landscape needs `https://`. Runs on the final merged config, before boot.
 */
@ValidatorConstraint({ name: 'portalSchemeForLandscape', async: false })
export class PortalSchemeForLandscape implements ValidatorConstraintInterface {
  validate(v: unknown, args: ValidationArguments): boolean {
    const url = (v as ErrorPortalConfig | undefined)?.url;
    if (typeof url !== 'string' || !/^http:/i.test(url)) return true; // https (or invalid: reported elsewhere)
    const landscape = (args.object as { app?: { landscape?: string } }).app?.landscape;
    return landscape === LOCAL_LANDSCAPE;
  }

  defaultMessage(): string {
    return `errorPortal.url must be https:// outside the local landscape '${LOCAL_LANDSCAPE}'`;
  }
}
