import type { PairingTransport } from "@cropskit/core/pairing";
import type { Client } from "./client.ts";
import { explain } from "./errors.ts";

export type Provider = Awaited<ReturnType<PairingTransport["connect"]>>;
type Request = { method: string; params?: unknown };
/** Answers what a node can answer, over the app's own RPC. */
export type ReadFromNode = (chainId: number, request: Request) => Promise<unknown>;

/** What we ask wallets for. They grant what they support. */
export const METHODS: string[] = [
  "eth_sendTransaction",
  "personal_sign",
  "eth_signTypedData",
  "eth_signTypedData_v4",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
  "wallet_watchAsset",
  "wallet_getCapabilities",
  "wallet_sendCalls",
  "wallet_getCallsStatus",
  "wallet_showCallsStatus",
];
export const EVENTS: string[] = ["accountsChanged", "chainChanged"];

/** Only a wallet may see these, so they never fall through to a node. */
const WALLET_ONLY = /^(wallet_|personal_|eth_sign|eth_sendTransaction$)/;
/** Where the chain in use is kept for a reload, together with the topic of its session. */
const CHAIN_KEY = "cropskit.chain";
type StoredChain = { topic: string; chainId: number };

/** `eip155:1:0xabc` (CAIP-10), `eip155:1` (CAIP-2), `0x1`, `1` and `"1"` all name chain 1. */
const chainIdOf = (value: unknown): number =>
  Number(/^(?:eip155:)?(\w+)/.exec(String(value))?.[1] ?? Number.NaN);
const addressOf = (account: string): string => account.split(":").at(-1) ?? account;
/** For whatever involves the wallet. A node's errors are not about WalletConnect. */
const fail = (error: unknown): never => {
  throw explain(error);
};
/** An EIP-1193 error. */
export const refusal = (code: number, message: string): Error =>
  Object.assign(new Error(message), { code });

function namespacesOf(client: Client, topic: string) {
  try {
    return client.session.get(topic).namespaces;
  } catch (error) {
    // The session is gone.
    return fail(error);
  }
}

/**
 * The EVM accounts and permissions of a session. Wallets key them `eip155`, or `eip155:1` for what
 * holds on one chain only.
 */
export function permissionsOf(
  client: Client,
  topic: string,
): {
  accounts: string[];
  chainIds: Set<number>;
  methodsOn: (chainId: number) => Set<string>;
} {
  const granted = Object.entries(namespacesOf(client, topic))
    .filter(([key]) => key.split(":")[0] === "eip155")
    .map(([key, { accounts, methods }]) => ({ key, accounts, methods }));
  const accounts = granted.flatMap((namespace) => namespace.accounts);
  return {
    accounts,
    chainIds: new Set(accounts.map(chainIdOf)),
    methodsOn(chainId) {
      const here = granted.filter((entry) => entry.accounts.some((a) => chainIdOf(a) === chainId));
      // A wallet can move to a chain that the session does not list. What it allows everywhere holds.
      const general = granted.filter(({ key }) => key === "eip155");
      return new Set((here.length > 0 ? here : general).flatMap(({ methods }) => methods));
    },
  };
}

/** Presents one WalletConnect session as an EIP-1193 provider. `close` stops it listening. */
export async function openSession(
  client: Client,
  topic: string,
  readFromNode: ReadFromNode,
): Promise<{ provider: Provider; close: () => void }> {
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  const emit = (event: string, data: unknown): void =>
    listeners.get(event)?.forEach((listener) => listener(data));

  const [firstChainId = 1] = permissionsOf(client, topic).chainIds;
  const stored = await client.core.storage.getItem<StoredChain>(CHAIN_KEY).catch(() => undefined);
  let chainId = stored?.topic === topic ? stored.chainId : firstChainId;
  /** The accounts that the user last picked on each chain. Wallets need not update the session. */
  const selected = new Map<number, string[]>();

  function setChain(next: number): void {
    if (!next || next === chainId) return;
    const before = accounts();
    chainId = next;
    // Only a reload needs it, so a full disk should not fail the switch.
    const chain: StoredChain = { topic, chainId };
    client.core.storage.setItem(CHAIN_KEY, chain).catch(() => undefined);
    emit("chainChanged", `0x${next.toString(16)}`);
    // Smart accounts can have another address on each chain.
    if (accounts().join() !== before.join()) emit("accountsChanged", accounts());
  }

  function accounts(): string[] {
    const picked = selected.get(chainId);
    if (picked) return picked;
    const all = permissionsOf(client, topic).accounts;
    const here = all.filter((account) => chainIdOf(account) === chainId);
    return [...new Set((here.length > 0 ? here : all).map(addressOf))];
  }

  const askWallet = (method: string, params: unknown): Promise<unknown> =>
    client
      .request({ topic, chainId: `eip155:${chainId}`, request: { method, params } })
      .catch(fail);

  async function request({ method, params }: Request): Promise<unknown> {
    const granted = permissionsOf(client, topic);
    const methods = granted.methodsOn(chainId);
    if (method === "eth_chainId") return `0x${chainId.toString(16)}`;
    if (method === "eth_accounts" || method === "eth_requestAccounts") return accounts();
    if (method === "wallet_switchEthereumChain") {
      const target = Array.isArray(params) ? chainIdOf(params[0]?.chainId) : Number.NaN;
      // The session covers the approved chains at once, so switching between them needs no prompt.
      if (!granted.chainIds.has(target)) {
        if (!methods.has(method))
          throw refusal(4902, `The wallet did not approve chain ${target}.`);
        await askWallet(method, params);
      }
      setChain(target);
      return null;
    }
    if (methods.has(method)) return askWallet(method, params);
    if (WALLET_ONLY.test(method)) throw refusal(4200, `The wallet did not approve ${method}.`);
    return readFromNode(chainId, { method, params });
  }

  const onEvent: Parameters<typeof client.on<"session_event">>[1] = (message) => {
    if (message.topic !== topic) return;
    const { event, chainId: from } = message.params;
    if (event.name === "chainChanged") setChain(chainIdOf(event.data) || chainIdOf(from));
    if (event.name === "accountsChanged" && Array.isArray(event.data)) {
      const picked = event.data.map(String);
      // Only accounts with a prefix (CAIP-10) name their own chain.
      const [first = ""] = picked;
      const chain = chainIdOf(first.startsWith("eip155:") ? first : from);
      selected.set(chain, [...new Set(picked.map(addressOf))]);
      if (chain === chainId) emit("accountsChanged", accounts());
    }
  };
  const onUpdate = (message: { topic: string }): void => {
    if (message.topic !== topic) return;
    selected.clear();
    emit("accountsChanged", accounts());
  };
  const onEnd = (message: { topic: string }): void => {
    if (message.topic !== topic) return;
    close();
    emit("disconnect", refusal(4900, "The wallet ended the session."));
  };
  client.on("session_event", onEvent);
  client.on("session_update", onUpdate);
  client.on("session_delete", onEnd);
  client.on("session_expire", onEnd);
  function close(): void {
    client.off("session_event", onEvent);
    client.off("session_update", onUpdate);
    client.off("session_delete", onEnd);
    client.off("session_expire", onEnd);
  }

  const provider = {
    request,
    on(event: string, listener: (data: unknown) => void) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeListener(event: string, listener: (data: unknown) => void) {
      listeners.get(event)?.delete(listener);
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types each method's result, which only the wallet decides.
  return { provider: provider as Provider, close };
}
