/** The local landscape of the fork (docker / k3d / tilt / garden). Real-world effects are off here by default. */
const LOCAL_LANDSCAPE = 'lapras';

/**
 * Fail-closed effect policy: commands that mutate bookings or log in to the real KTMB account are
 * refused in the local landscape unless explicitly enabled (`app.allowLocalEffects`).
 * (FORK-CONTEXT hard safety rules: never buy/reserve/hold real tickets, never log into the real KTMB account.)
 */
class EffectPolicy {
  constructor(
    private readonly landscape: string,
    private readonly allowLocalEffects: boolean = false,
  ) {}

  /** Undefined when allowed, otherwise the reason the action is refused. */
  denial(action: string): string | undefined {
    if (this.landscape === LOCAL_LANDSCAPE && !this.allowLocalEffects)
      return `'${action}' has real-world effects and is disabled in the local landscape '${LOCAL_LANDSCAPE}' (set app.allowLocalEffects=true only against fixtures/sandboxes)`;
    return undefined;
  }
}

export { EffectPolicy, LOCAL_LANDSCAPE };
