import {
  type Config,
  sendCalls,
  type SendCallsParameters,
  type SendCallsReturnType,
} from "@wagmi/core";
import { CropsKitError, normalizeError } from "./errors.ts";
import {
  type CapabilityScope,
  getAtomicStatus,
  getMergedCapabilities,
  resolveScope,
} from "./merged-capabilities.ts";

/** What `wagmi`'s `sendCalls` takes, without the ways to give up atomicity. */
export type SendAtomicCallsParameters<Calls extends readonly unknown[] = readonly unknown[]> =
  CapabilityScope & Pick<SendCallsParameters<Config, number, Calls>, "calls" | "capabilities">;

/**
 * Sends calls that all succeed or all have no effect (EIP-5792 with `atomicRequired`). Follow them
 * with `wagmi`'s `waitForCallsStatus` and the returned `id`.
 *
 * It never sends the calls one by one instead. A wallet that cannot run them as one batch makes it
 * reject with `E_ATOMIC_UNSUPPORTED`, and a user who declines the account upgrade that the wallet
 * needs first, with `E_UPGRADE_REJECTED`.
 */
export async function sendAtomicCalls<const Calls extends readonly unknown[]>(
  config: Config,
  parameters: SendAtomicCallsParameters<Calls>,
): Promise<SendCallsReturnType> {
  try {
    const scope = resolveScope(config, parameters);
    // A wallet that will not say gets the request anyway, and has to refuse it by itself.
    const known = await getMergedCapabilities(config, scope).catch(() => undefined);
    if (known && getAtomicStatus(known) === "unsupported")
      throw new CropsKitError("E_ATOMIC_UNSUPPORTED");
    const { calls, capabilities } = parameters;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` checks `calls` against a chain that is only known at runtime.
    const request = { ...scope, calls, capabilities, forceAtomic: true } as SendCallsParameters;
    return await sendCalls(config, request);
  } catch (cause) {
    const error = normalizeError(cause);
    throw error.code === "E_METHOD_UNSUPPORTED"
      ? new CropsKitError("E_ATOMIC_UNSUPPORTED", { cause })
      : error;
  }
}
