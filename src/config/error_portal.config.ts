import { IsString, Validate, ValidatorConstraint, type ValidatorConstraintInterface } from 'class-validator';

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
      return new URL(v).host !== '';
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
