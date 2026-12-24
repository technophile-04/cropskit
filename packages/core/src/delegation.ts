import type { Config } from "@wagmi/core";
import { type Address, getAddress } from "viem";
import { getCode } from "viem/actions";
import { normalizeError } from "./errors.ts";

/**
 * What kind of account an address is on one chain. An account that delegated through EIP-7702 has
 * code, but its owner's key still controls it, so it stays an EOA.
 */
export type AccountDelegation =
  /** No code here. A smart account that is not deployed yet looks the same. */
  | { kind: "eoa" }
  /** An EOA that runs the code of `delegate`. */
  | { kind: "delegated-eoa"; delegate: Address }
  | { kind: "contract" };

/** `0xef0100`, then the 20 bytes of the delegate. Some nodes answer in upper case. */
const DESIGNATOR = /^0xef0100([\da-f]{40})$/i;

/**
 * Reads whether an account delegated to a contract (EIP-7702). Each chain has its own answer. Asks
 * the app's RPC node, not the wallet, and rejects with a `CropsKitError`.
 */
export async function getAccountDelegation(
  config: Config,
  { address, chainId }: { address: Address; chainId: number },
): Promise<AccountDelegation> {
  try {
    const code = await getCode(config.getClient({ chainId }), { address });
    if (!code) return { kind: "eoa" };
    const [, delegate] = DESIGNATOR.exec(code) ?? [];
    return delegate === undefined
      ? { kind: "contract" }
      : { kind: "delegated-eoa", delegate: getAddress(`0x${delegate}`) };
  } catch (error) {
    throw normalizeError(error);
  }
}
