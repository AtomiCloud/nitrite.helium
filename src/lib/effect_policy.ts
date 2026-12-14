import { hostOf, isFixtureHost } from '../util/hosts.ts';

/** Local development landscapes of the fork (docker / k3d / tilt / garden). One list, used everywhere. */
const LOCAL_LANDSCAPES: readonly string[] = ['lapras', 'tauros'];
/** Hosted landscapes where real-world effects are the product. Anything else is unknown and denied. */
const HOSTED_LANDSCAPES: readonly string[] = ['pichu', 'pikachu', 'raichu'];

const isLocalLandscape = (l: string): boolean => LOCAL_LANDSCAPES.includes(l);

/**
 * Fail-closed effect policy: commands that mutate bookings or log in to the real KTMB account.
 * - hosted landscapes: allowed;
 * - local landscapes: denied unless `app.allowLocalEffects` is set AND every destination (Zinc, KTMB api/app)
 *   is a local/in-cluster fixture host, so the opt-in alone can never reach the real account;
 * - any other landscape: denied (unknown profile).
 * (FORK-CONTEXT hard safety rules: never buy/reserve/hold real tickets, never log into the real KTMB account.)
 */
class EffectPolicy {
  constructor(
    private readonly landscape: string,
    private readonly allowLocalEffects: boolean = false,
    /** URLs / host:port the effects would reach. */
    private readonly destinations: readonly string[] = [],
  ) {}

  /** Undefined when allowed, otherwise the reason the action is refused. */
  denial(action: string): string | undefined {
    if (HOSTED_LANDSCAPES.includes(this.landscape)) return undefined;
    if (!isLocalLandscape(this.landscape))
      return `'${action}' has real-world effects and is refused in unknown landscape '${this.landscape}'`;
    if (!this.allowLocalEffects)
      return `'${action}' has real-world effects and is disabled in the local landscape '${this.landscape}' (set app.allowLocalEffects=true only against fixtures)`;
    const real = this.destinations.filter(d => {
      const h = hostOf(d);
      return h === undefined || !isFixtureHost(h);
    });
    if (real.length > 0)
      return `'${action}' is refused in the local landscape: destination(s) ${real.join(', ')} are not fixture hosts`;
    return undefined;
  }
}

export { EffectPolicy, LOCAL_LANDSCAPES, HOSTED_LANDSCAPES, isLocalLandscape };
