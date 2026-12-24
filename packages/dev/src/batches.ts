import { viemClientToEip1193 } from "@cropskit/core/session";
import {
  type Address,
  AtomicityNotSupportedError,
  bytesToHex,
  type Client,
  DuplicateIdError,
  type Hex,
  numberToHex,
  type RpcTransactionReceipt,
  UnknownBundleIdError,
  UnsupportedNonOptionalCapabilityError,
} from "viem";
import { waitForTransactionReceipt } from "viem/actions";

type Capabilities = Record<string, { optional?: boolean }>;
type Call = { to?: Address; data?: Hex; value?: Hex; capabilities?: Capabilities };

/** What an app sends with `wallet_sendCalls` (EIP-5792). */
export type SendCallsRequest = {
  id?: string;
  from?: Address;
  chainId: Hex;
  atomicRequired: boolean;
  calls: readonly Call[];
  capabilities?: Capabilities;
};

type Batch = {
  client: Client;
  calls: readonly Call[];
  hashes: Hex[];
  /** No further call of it will be sent. */
  ended: boolean;
};

const receiptOf = (client: Client, hash: Hex): Promise<RpcTransactionReceipt | null> =>
  client.request({ method: "eth_getTransactionReceipt", params: [hash] });

/**
 * Runs batches of calls one transaction at a time, because an ordinary account cannot do better. It
 * says so, and refuses the apps that need more (EIP-5792 `atomicRequired`).
 */
export class Batches {
  readonly #batches = new Map<string, Batch>();

  /** Resolves once the first call is sent. The rest follow by themselves. */
  async send(client: Client, from: Address, request: SendCallsRequest): Promise<{ id: string }> {
    const { atomicRequired, calls, capabilities } = request;
    if (atomicRequired)
      throw new AtomicityNotSupportedError(
        new Error("The Dev Wallet sends calls one by one, so a later one can fail by itself."),
      );
    for (const asked of [capabilities, ...calls.map((call) => call.capabilities)])
      for (const [name, { optional }] of Object.entries(asked ?? {}))
        if (!optional)
          throw new UnsupportedNonOptionalCapabilityError(
            new Error(`The Dev Wallet does not support "${name}".`),
          );
    const id = request.id ?? bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    if (this.#batches.has(id)) throw new DuplicateIdError(new Error(`"${id}" was sent before.`));

    const provider = viemClientToEip1193(client);
    const batch: Batch = { client, calls, hashes: [], ended: false };
    const sendNext = async (): Promise<Hex | undefined> => {
      const call = calls[batch.hashes.length];
      if (!call) return undefined;
      const { capabilities: _, ...transaction } = call;
      const hash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from, ...transaction }],
      });
      batch.hashes.push(hash);
      return hash;
    };
    // Before anything is sent, so that no second batch with this id gets through meanwhile.
    this.#batches.set(id, batch);
    const first = await sendNext().catch((error: unknown) => {
      // A batch that cannot even start is refused, and its id is free again.
      this.#batches.delete(id);
      throw error;
    });
    void (async () => {
      let hash = first;
      while (hash) {
        const { status } = await waitForTransactionReceipt(client, { hash, pollingInterval: 250 });
        // EIP-5792: a wallet must stop at the first call that fails.
        hash = status === "success" ? await sendNext() : undefined;
      }
    })()
      // `statusOf` tells what became of it.
      .catch(() => {})
      .finally(() => {
        batch.ended = true;
      });
    return { id };
  }

  /** Answers `wallet_getCallsStatus`, from what the chain has now. */
  async statusOf(id: string): Promise<object> {
    const batch = this.#batches.get(id);
    if (!batch) throw new UnknownBundleIdError(new Error(`This page did not send "${id}".`));
    const { client, calls, hashes, ended } = batch;
    const found = await Promise.all(hashes.map((hash) => receiptOf(client, hash)));
    const receipts = found.filter((receipt) => receipt !== null);
    const succeeded = receipts.filter(({ status }) => status === "0x1").length;
    let status = 100;
    if (ended && receipts.length === found.length)
      status = succeeded === calls.length ? 200 : succeeded > 0 ? 600 : 500;
    return {
      version: "2.0.0",
      id,
      chainId: numberToHex(client.chain?.id ?? 0),
      status,
      atomic: false,
      receipts,
    };
  }
}
