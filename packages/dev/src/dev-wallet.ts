import { CropsKitError } from "@cropskit/core/config";
import { sessionConnector } from "@cropskit/core/session";
import type { Connector, CreateConnectorFn } from "@wagmi/core";
import {
  type Address,
  type Chain,
  ChainDisconnectedError,
  createClient,
  type EIP1193Provider,
  type Hex,
  http,
  type LocalAccount,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Batches } from "./batches.ts";
import {
  createDevPrivateKey,
  type DevKeyOptions,
  getDevPrivateKey,
  watchDevPrivateKey,
} from "./key.ts";
import { type Account, createProvider, impersonate } from "./provider.ts";

export type DevWalletOptions = {
  /**
   * Lets the wallet work on every chain of the app, not just on local ones. Browser storage is not a
   * safe place for real funds, so the wallet's name then says that it is on live networks.
   */
  allowLiveNetworks?: boolean;
} & (
  | (DevKeyOptions & { privateKey?: never; impersonateAddress?: never })
  | {
      /** Always use this key, and store none. Everyone who opens the app can read it. */
      privateKey: Hex;
      impersonateAddress?: never;
      storage?: never;
    }
  | {
      /** Send transactions as this account without its key, which Anvil and Hardhat allow. */
      impersonateAddress: Address;
      privateKey?: never;
      storage?: never;
    }
);

/** Set on a Dev Wallet that can reach live networks. */
export type DevWalletWarning = {
  code: "W_LIVE_NETWORKS";
  /** The chains of the app that are not local. */
  chainIds: readonly number[];
  /** What to show to the user. */
  message: string;
};

type AppConfig = Parameters<CreateConnectorFn>[0];

/** What Anvil, Hardhat and Foundry's and Hardhat's chain definitions use. */
const LOCAL_CHAINS = new Set([31_337, 1_337]);

/** In `wagmi`'s storage while the user is connected, with the chain that the wallet is on. */
const CONNECTED = "devWallet.connected";

// A registered symbol, so that two installed copies of this package still agree on it.
const WARNING: unique symbol = Symbol.for("cropskit.devWalletWarning");
type WithWarning = { [WARNING]?: DevWalletWarning | undefined };

/** Why a connector should not be trusted with real funds, or `undefined` if there is no reason. */
export function getDevWalletWarning(
  connector: Connector & WithWarning,
): DevWalletWarning | undefined {
  return connector[WARNING];
}

function warningFor(chains: readonly Chain[]): DevWalletWarning | undefined {
  const live = chains.filter(({ id }) => !LOCAL_CHAINS.has(id));
  if (live.length === 0) return undefined;
  const names = live.map(({ name }) => name).join(", ");
  return {
    code: "W_LIVE_NETWORKS",
    chainIds: live.map(({ id }) => id),
    message: `This wallet is for development, and can reach ${names}. Its key is in the browser, which is not a safe place for real funds.`,
  };
}

const refusal = (): Error =>
  new Error(
    "devWallet() only works on local chains (31337 and 1337). Add `foundry` or `hardhat` from viem/chains to `chains`, or pass `allowLiveNetworks: true`.",
  );

/**
 * Dev Wallet: a wallet for local development that needs no extension and approves everything by
 * itself. Connecting makes a private key, unless the browser or the options have one.
 *
 * In an app without local chains it stays out of the picker, so it can be left in for production.
 */
export function devWallet(options: DevWalletOptions = {}): CreateConnectorFn {
  return (config) => {
    const chains = config.chains.filter(
      ({ id }) => options.allowLiveNetworks || LOCAL_CHAINS.has(id),
    );
    const warning = warningFor(chains);
    const connector: ReturnType<CreateConnectorFn> & WithWarning = sessionConnector({
      id: "devWallet",
      name: warning ? "Dev Wallet (live networks)" : "Dev Wallet",
      meta: { group: "dev", presents: "inline", listed: chains.length > 0 },
      session: createSession(config, chains, options),
    })(config);
    connector[WARNING] = warning;
    return connector;
  };
}

function createSession(
  config: AppConfig,
  chains: readonly Chain[],
  options: DevWalletOptions,
): Parameters<typeof sessionConnector>[0]["session"] {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` types only its own keys.
  const storage = config.storage as {
    getItem(key: string): unknown;
    setItem(key: string, value: string): unknown;
    removeItem(key: string): unknown;
  } | null;
  const batches = new Batches();
  /** The stored key that the wallet uses now. */
  let current: { privateKey: Hex; chainId: number } | undefined;

  function clientOf(account: LocalAccount | Address, chainId: number) {
    const chain = chains.find(({ id }) => id === chainId);
    if (!chain) throw new ChainDisconnectedError(refusal());
    return createClient({ account, chain, transport: config.transports?.[chainId] ?? http() });
  }

  function openAccount(): Account | undefined {
    const chainIds = chains.map(({ id }) => id);
    const { impersonateAddress: address } = options;
    if (address)
      return {
        address,
        chainIds,
        impersonated: true,
        async clientOn(chainId) {
          const client = clientOf(address, chainId);
          await impersonate(client, address);
          return client;
        },
      };
    const privateKey = options.privateKey ?? getDevPrivateKey(options);
    if (!privateKey) return undefined;
    const account = privateKeyToAccount(privateKey);
    return {
      address: account.address,
      chainIds,
      impersonated: false,
      clientOn: async (chainId) => clientOf(account, chainId),
    };
  }

  async function open(chainId: number): Promise<EIP1193Provider | null> {
    const account = openAccount();
    if (!account) return null;
    const privateKey = getStoredKey();
    current = privateKey && { privateKey, chainId };
    return createProvider(account, {
      chainId,
      batches,
      async onChain(next) {
        if (current) current.chainId = next;
        await storage?.setItem(CONNECTED, String(next));
      },
    });
  }

  /** The key that `setDevPrivateKey` can change, or `undefined` if the options fix the account. */
  const getStoredKey = (): Hex | undefined =>
    options.privateKey || options.impersonateAddress ? undefined : getDevPrivateKey(options);

  return {
    async restore() {
      const last = Number(await storage?.getItem(CONNECTED));
      // An app may have dropped the chain since the last visit.
      return chains.some(({ id }) => id === last) ? open(last) : null;
    },
    async login() {
      const start = chains.find(({ id }) => LOCAL_CHAINS.has(id)) ?? chains[0];
      if (!start) throw new CropsKitError("E_UNSUPPORTED_CHAIN", { cause: refusal() });
      if (!openAccount()) createDevPrivateKey(options);
      const provider = await open(start.id);
      if (!provider) throw new CropsKitError("E_STORAGE_UNAVAILABLE");
      await storage?.setItem(CONNECTED, String(start.id));
      return provider;
    },
    async logout() {
      current = undefined;
      await storage?.removeItem(CONNECTED);
    },
    subscribe: (onChange) =>
      watchDevPrivateKey(() => {
        const privateKey = getStoredKey();
        if (!current || current.privateKey === privateKey) return;
        if (privateKey) {
          void open(current.chainId).then(onChange);
        } else {
          current = undefined;
          void storage?.removeItem(CONNECTED);
          onChange(null);
        }
      }),
  };
}
