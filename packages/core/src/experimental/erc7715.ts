/**
 * Execution permissions, ERC-7715. It is a draft: this entry point can change or go away in any
 * release.
 */
import { type Config, type Connector, getConnectorClient } from "@wagmi/core";
import { type Address, type Hex, numberToHex } from "viem";
import { normalizeError } from "../errors.ts";

/** A permission or a rule. Each `type` has its own ERC, which says what goes into `data`. */
type Typed = { type: string; data: Record<string, unknown> };

export type ExecutionPermissionRequest = {
  chainId: number;
  /** The account that grants it. Leave it out to let the user choose one. */
  from?: Address;
  /** The account that may use it, such as a session key of the app. */
  to: Address;
  /** What `to` may do, and whether the user may change how much of it. */
  permission: Typed & { isAdjustmentAllowed: boolean };
  /** Its limits, such as `{ type: "expiry", data: { timestamp } }`. */
  rules?: readonly Typed[];
};

/**
 * What the user granted. It can differ from the request, so read the amounts and rules from here.
 * Whoever has `context` and the key of `to` can use the permission.
 */
export type GrantedExecutionPermission = ExecutionPermissionRequest & {
  context: Hex;
  /** Accounts to deploy first. Call each `factory` with its `factoryData`. */
  dependencies: readonly { factory: Address; factoryData: Hex }[];
  /** The contract that redeems the permission (ERC-7710). */
  delegationManager: Address;
};

/** The same on the wire, where a chain id is hex. */
type OnWire<T extends { chainId: number }> = Omit<T, "chainId"> & { chainId: Hex };
type RequestPermissions = {
  Method: "wallet_requestExecutionPermissions";
  Parameters: OnWire<ExecutionPermissionRequest>[];
  ReturnType: OnWire<GrantedExecutionPermission>[];
};

/**
 * Asks the user to let another account act for theirs, within limits (ERC-7715
 * `wallet_requestExecutionPermissions`). Rejects with a `CropsKitError`, which is
 * `E_METHOD_UNSUPPORTED` if the wallet does not know about this.
 */
export async function requestExecutionPermissions(
  config: Config,
  {
    permissions,
    connector,
  }: {
    permissions: readonly ExecutionPermissionRequest[];
    /** Defaults to the current wallet. */
    connector?: Connector;
  },
): Promise<GrantedExecutionPermission[]> {
  try {
    // Each permission names its own chain, so it does not matter which one the wallet is on.
    const client = await getConnectorClient(config, {
      assertChainId: false,
      ...(connector && { connector }),
    });
    const granted = await client.request<RequestPermissions>(
      {
        method: "wallet_requestExecutionPermissions",
        params: permissions.map((permission) => ({
          ...permission,
          chainId: numberToHex(permission.chainId),
        })),
      },
      // Trying again would open a second prompt.
      { retryCount: 0 },
    );
    return granted.map((permission) => ({ ...permission, chainId: Number(permission.chainId) }));
  } catch (error) {
    throw normalizeError(error);
  }
}
