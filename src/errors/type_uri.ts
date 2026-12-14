interface TypeUriParts {
  portalUrl: string;
  landscape: string;
  platform: string;
  service: string;
  module: string;
  version: string;
  id: string;
}

/**
 * The one place a Problem `type` address is built:
 * `{errorPortal.url}/docs/{landscape}/{platform}/{service}/{module}/{version}/{id}`.
 */
const typeUri = (p: TypeUriParts): string =>
  `${p.portalUrl.replace(/\/+$/, '')}/docs/${p.landscape}/${p.platform}/${p.service}/${p.module}/${p.version}/${p.id}`;

export { typeUri };
export type { TypeUriParts };
