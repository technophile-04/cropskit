import {
  type Config,
  type Connector,
  ConnectorNotConnectedError,
  getConnectorClient,
} from "@wagmi/core";
import type { Address } from "viem";
import { EXPIRED, withDeadline } from "./deadline.ts";
import { CropsKitError, normalizeError } from "./errors.ts";

/**
 * Whether a batch of calls can be all-or-nothing on a chain. With `ready` the wallet first asks the
 * user to upgrade the account, for example through EIP-7702.
 */
export type AtomicStatus = "supported" | "ready" | "unsupported";

/**
 * What a wallet can do on one chain, by capability name, exactly as the wallet reported it. Read the
 * well-known ones with `getAtomicStatus` and `hasPaymasterService`.
 */
export type Capabilities = { readonly [capability: string]: unknown };

/** Which wallet to ask, and about what. Defaults to the current wallet, its account and its chain. */
export type CapabilityScope = {
  account?: Address;
  chainId?: number;
  connector?: Connector;
};

/** Silent for the user, but it can go through a relay to a phone. */
const DEADLINE_MS = 10_000;

/** Settles the defaults, so that later steps reach the same wallet even if the user switches. */
export function resolveScope(config: Config, scope: CapabilityScope): Required<CapabilityScope> {
  const { connections, current } = config.state;
  const connection = connections.get(scope.connector?.uid ?? current ?? "");
  if (!connection) throw new ConnectorNotConnectedError();
  return {
    account: scope.account ?? connection.accounts[0],
    chainId: scope.chainId ?? connection.chainId,
    connector: connection.connector,
  };
}

/**
 * Asks the wallet what it can do on a chain (EIP-5792 `wallet_getCapabilities`). It opens no UI. A
 * wallet without EIP-5792 has no capabilities. Rejects with a `CropsKitError`.
 *
 * Unlike `viem` 2.58, this includes what the wallet lists under `"0x0"`, meaning every chain. It also
 * asks without naming a chain, because wallets may then leave `"0x0"` out.
 */
export async function getMergedCapabilities(
  config: Config,
  scope: CapabilityScope = {},
): Promise<Capabilities> {
  const ask = async (): Promise<Capabilities> => {
    const { account, chainId, connector } = resolveScope(config, scope);
    // The app does not have to know the chain that the wallet is on.
    const client = await getConnectorClient(config, { account, connector, assertChainId: false });
    const byChain = await client.request({ method: "wallet_getCapabilities", params: [account] });
    const on = (wanted: number) =>
      Object.entries(byChain)
        .filter(([chain]) => Number(chain) === wanted)
        .map(([, capabilities]) => capabilities);
    return Object.assign({}, ...on(0), ...on(chainId));
  };
  try {
    const answer = await withDeadline(ask(), { deadlineMs: DEADLINE_MS });
    if (answer === EXPIRED) throw new CropsKitError("E_CONNECT_TIMEOUT");
    return answer;
  } catch (cause) {
    const error = normalizeError(cause);
    if (error.code === "E_METHOD_UNSUPPORTED") return {};
    throw error;
  }
}

const fieldOf = (capabilities: Capabilities, name: string, field: string): unknown => {
  const capability = capabilities[name];
  return typeof capability === "object" && capability !== null
    ? Reflect.get(capability, field)
    : undefined;
};

/** Reads the `atomic` capability. Per EIP-5792, a wallet that does not mention it cannot batch. */
export function getAtomicStatus(capabilities: Capabilities): AtomicStatus {
  const status = fieldOf(capabilities, "atomic", "status");
  return status === "supported" || status === "ready" ? status : "unsupported";
}

/**
 * Whether the wallet lets the app pay for gas through an ERC-7677 paymaster. To use one, pass
 * `capabilities: { paymasterService: { url } }` along with the calls.
 *
 * The wallet and every visitor can read that `url`. Point it at an endpoint of your own server that
 * checks the request and forwards it, and keep the paymaster's API key there.
 */
export function hasPaymasterService(capabilities: Capabilities): boolean {
  return fieldOf(capabilities, "paymasterService", "supported") === true;
}
