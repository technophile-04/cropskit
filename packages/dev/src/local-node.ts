/**
 * What only a local chain can do, for the Dev Wallet and the `cropskit dev` CLI. It imports nothing,
 * and leaves the transport to its caller.
 */

/** Sends one JSON-RPC request. Rejects with a numeric `code` when the node answers with an error. */
export type JsonRpcRequest = (request: { method: string; params?: unknown[] }) => Promise<unknown>;

export type LocalNode = {
  kind: "anvil" | "hardhat";
  /** Sets an account's balance, in wei. */
  setBalance(address: string, wei: bigint): Promise<void>;
  /** Lets anyone send transactions from this account without its key. */
  impersonate(address: string): Promise<void>;
  stopImpersonating(address: string): Promise<void>;
  /** Takes the chain back to how it started. A fork stays a fork of the same block. */
  reset(): Promise<void>;
};

const REMEDIATION = {
  E_NOT_LOCAL_NODE: "Start `anvil` or `npx hardhat node`, and use the URL that it prints.",
  E_RESET_UNSUPPORTED: "Restart the node instead. That starts the chain over.",
};

export class LocalNodeError extends Error {
  override readonly name = "LocalNodeError" as const;
  readonly code: keyof typeof REMEDIATION;
  readonly remediation: string;

  constructor(code: keyof typeof REMEDIATION, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
    this.remediation = REMEDIATION[code];
  }
}

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

/** Finds out which kind of local node answers. Rejects with a `LocalNodeError` if it is neither. */
export async function connectLocalNode(request: JsonRpcRequest): Promise<LocalNode> {
  /** The result, or `undefined` when the node says no. A node that says nothing is an error. */
  const ask = (method: string): Promise<unknown> =>
    request({ method }).catch((error: unknown) => {
      if (typeof fieldOf(error, "code") !== "number") throw error;
      return undefined;
    });

  const answer = await ask("web3_clientVersion");
  const version = typeof answer === "string" ? answer : "a node without a name";
  let kind = /^(anvil|hardhat)/.exec(version.toLowerCase())?.[1];
  // Anvil comes first, because it also answers to Hardhat's methods.
  if (!kind && (await ask("anvil_nodeInfo"))) kind = "anvil";
  if (!kind && (await ask("hardhat_metadata"))) kind = "hardhat";
  if (kind !== "anvil" && kind !== "hardhat")
    throw new LocalNodeError("E_NOT_LOCAL_NODE", `This is ${version}, not Anvil or Hardhat.`);

  const control = async (name: string, ...params: unknown[]): Promise<void> => {
    await request({ method: `${kind}_${name}`, params });
  };
  return {
    kind,
    setBalance: (address, wei) => control("setBalance", address, `0x${wei.toString(16)}`),
    impersonate: (address) => control("impersonateAccount", address),
    stopImpersonating: (address) => control("stopImpersonatingAccount", address),
    async reset() {
      // Without the fork as a parameter, both kinds drop it and start an empty chain.
      if (kind === "anvil") {
        const fork = fieldOf(await ask("anvil_nodeInfo"), "forkConfig");
        const [jsonRpcUrl, blockNumber] = [
          fieldOf(fork, "forkUrl"),
          fieldOf(fork, "forkBlockNumber"),
        ];
        return control("reset", ...(jsonRpcUrl ? [{ forking: { jsonRpcUrl, blockNumber } }] : []));
      }
      if (fieldOf(await ask("hardhat_metadata"), "forkedNetwork"))
        throw new LocalNodeError(
          "E_RESET_UNSUPPORTED",
          "Hardhat does not say what it forked, so a reset would lose the fork.",
        );
      return control("reset").catch((error: unknown) => {
        // Since version 3.
        if (fieldOf(error, "code") !== -32_004) throw error;
        const message = "This version of Hardhat cannot reset.";
        throw new LocalNodeError("E_RESET_UNSUPPORTED", message, { cause: error });
      });
    },
  };
}
