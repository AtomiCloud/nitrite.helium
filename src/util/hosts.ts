/** Hosts that are local or in-cluster fixtures, never an internet service. */
const isFixtureHost = (h: string): boolean =>
  h === 'localhost' ||
  h === '127.0.0.1' ||
  h === '[::1]' ||
  h.endsWith('.local') ||
  h.endsWith('.lvh.me') ||
  h.endsWith('.svc') ||
  h.endsWith('.svc.cluster.local') ||
  !h.includes('.'); // single-label in-cluster service name

/** Host of a URL, or of a bare `host[:port]`; undefined when unparseable. */
const hostOf = (s: string): string | undefined => {
  try {
    return new URL(s.includes('://') ? s : `http://${s}`).hostname;
  } catch {
    return undefined;
  }
};

export { isFixtureHost, hostOf };
