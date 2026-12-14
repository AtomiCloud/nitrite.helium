import type { ProblemDetails } from './problem_details';
import type { ProblemConstructor } from './error_info';
import { problems } from './error_info';
import type { Problem } from './problem';
import type { ErrorPortalConfig } from '../config/error_portal.config.ts';
import type { AppConfig } from '../config/app.config.ts';
import { LocalUnknownError } from './v1/local_unknown_error.ts';
import { typeUri } from './type_uri.ts';

class DetailFactory {
  constructor(
    private readonly errorPortal: ErrorPortalConfig,
    private readonly appConfig: AppConfig,
  ) {}

  private uriFor(entry: { version: string; id: string }): string {
    const ap = this.appConfig;
    return typeUri({
      portalUrl: this.errorPortal.url,
      landscape: ap.landscape,
      platform: ap.platform,
      service: ap.service,
      module: ap.module,
      version: entry.version,
      id: entry.id,
    });
  }

  toDetail<T extends Problem>(problem: T): ProblemDetails {
    const errorInfo = problems.get(problem.constructor as ProblemConstructor);
    if (errorInfo == null) {
      // Unregistered problem: report it as the generic registered unknown error (never a `none` type).
      const generic = problems.get(LocalUnknownError)!;
      return {
        detail: 'Error parsed not registered',
        title: 'Error occurred when parsing Error',
        status: 500,
        traceId: 'local',
        type: this.uriFor(generic),
        data: new LocalUnknownError('Error parsed not registered', {
          original: problem,
        }),
      };
    }
    const p: T = JSON.parse(JSON.stringify(problem));

    return {
      detail: problem.detail,
      title: errorInfo.title,
      status: errorInfo.status,
      traceId: 'local',
      type: this.uriFor(errorInfo),
      data: p,
    };
  }
}

export { DetailFactory };
