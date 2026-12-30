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
  type LocalAccount,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { type AppConfig, appTransport } from "./app-transport.ts";
import { Batches } from "./batches.ts";
import {
  createDevPrivateKey,
  type DevKeyOptions,
  getDevPrivateKey,
  watchDevPrivateKey,
} from "./key.ts";
import { type Account, createProvider, impersonate } from "./provider.ts";

export type DevWalletOptions = {
  /** Shown in the picker. Defaults to "Dev Wallet". */
  name?: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
  /**
   * Connects by itself when the page finds no session to restore, on a local chain only. It leaves users
   * alone who disconnected it or used another wallet. Off by default.
   */
  autoConnect?: boolean;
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

/** What Anvil, Hardhat and Foundry's and Hardhat's chain definitions use. */
const LOCAL_CHAINS = new Set([31_337, 1_337]);

const isLocal = ({ id }: Chain): boolean => LOCAL_CHAINS.has(id);

const ID = "devWallet";
/** In `wagmi`'s storage while the user is connected, with the chain that the wallet is on. */
const CONNECTED = `${ID}.connected`;
/** In its place once the user has disconnected, which tells them from one who was never here. */
const DISCONNECTED = "no";

/** What `CONNECTED` says. `undefined` if the user was never here, or for what we did not write. */
function lastSeen(stored: unknown): number | typeof DISCONNECTED | undefined {
  if (stored === DISCONNECTED) return stored;
  return typeof stored === "string" && /^\d+$/.test(stored) ? Number(stored) : undefined;
}

// Registered symbols, so that two installed copies of our packages still agree on them.
const WARNING: unique symbol = Symbol.for("cropskit.devWalletWarning");
/** Has `restoreSession` ask this on a first visit too, in place of `isAuthorized`. */
const AUTO_CONNECT: unique symbol = Symbol.for("cropskit.autoConnect");
type Marks = {
  [WARNING]?: DevWalletWarning | undefined;
  [AUTO_CONNECT]?: false | ((isFirstVisit: boolean) => Promise<boolean>);
};

/**
 * What `restoreSession` knows about the visit while it asks a wallet that may connect by itself.
 * `undefined` when anyone else asks, such as a user who connects by hand.
 */
type Asked = { isFirstVisit: boolean | undefined };

/** Why a connector should not be trusted with real funds, or `undefined` if there is no reason. */
export function getDevWalletWarning(connector: Connector & Marks): DevWalletWarning | undefined {
  return connector[WARNING];
}

function warningFor(chains: readonly Chain[]): DevWalletWarning | undefined {
  const live = chains.filter((chain) => !isLocal(chain));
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
  const { name = "Dev Wallet", icon, allowLiveNetworks, autoConnect = false } = options;
  return (config) => {
    const chains = config.chains.filter((chain) => allowLiveNetworks || isLocal(chain));
    const warning = warningFor(chains);
    const asked: Asked = { isFirstVisit: undefined };
    const connector: ReturnType<CreateConnectorFn> & Marks = sessionConnector({
      id: ID,
      name: warning ? `${name} (live networks)` : name,
      ...(icon !== undefined && { icon }),
      meta: { group: "dev", presents: "inline", listed: chains.length > 0 },
      session: createSession(config, chains, options, asked),
    })(config);
    connector[WARNING] = warning;
    connector[AUTO_CONNECT] =
      autoConnect &&
      ((isFirstVisit) => {
        asked.isFirstVisit = isFirstVisit;
        const isAuthorized = connector.isAuthorized();
        asked.isFirstVisit = undefined;
        return isAuthorized;
      });
    return connector;
  };
}

function createSession(
  config: AppConfig,
  chains: readonly Chain[],
  options: DevWalletOptions,
  asked: Asked,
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
    return createClient({ account, chain, transport: appTransport(config, chainId) });
  }

  function openAccount(): Account | undefined {
    const chainIds = chains.map(({ id }) => id);
    const { impersonateAddress: address } = options;
    if (address)
      return {
        address,
        chainIds,
        impersonated: true,
        clientOn: async (chainId) => clientOf(address, chainId),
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

  /** Connects on this chain, with a new key if there is none. Asks the chain nothing. */
  async function start({ id }: Chain): Promise<EIP1193Provider> {
    if (!openAccount()) createDevPrivateKey(options);
    const provider = await open(id);
    if (!provider) throw new CropsKitError("E_STORAGE_UNAVAILABLE");
    await storage?.setItem(CONNECTED, String(id));
    return provider;
  }

  /** Whether to connect without being asked, given what `CONNECTED` said. */
  function isWelcome(
    last: ReturnType<typeof lastSeen>,
    isFirstVisit: boolean | undefined,
  ): boolean {
    // Without storage, nothing would remember that the user disconnected.
    if (isFirstVisit === undefined || !storage || last === DISCONNECTED) return false;
    // The key can be gone with its tab, while the user never disconnected.
    return isFirstVisit || last !== undefined;
  }

  async function forget(): Promise<void> {
    current = undefined;
    if (options.autoConnect) await storage?.setItem(CONNECTED, DISCONNECTED);
    else await storage?.removeItem(CONNECTED);
  }

  const local = chains.find(isLocal);
  return {
    async restore() {
      // Before the first `await`, because it holds for this call alone.
      const { isFirstVisit } = asked;
      const last = lastSeen(await storage?.getItem(CONNECTED));
      // An app may have dropped the chain since the last visit.
      const chain = chains.find(({ id }) => id === last);
      // A first visit must not end up on a live network, whatever we wrote down before.
      const isSession = chain && (!isFirstVisit || isLocal(chain));
      const provider = isSession ? await open(chain.id) : null;
      if (provider || !local || !isWelcome(last, isFirstVisit)) return provider;
      return start(local);
    },
    async login() {
      const first = local ?? chains[0];
      if (!first) throw new CropsKitError("E_UNSUPPORTED_CHAIN", { cause: refusal() });
      if (options.impersonateAddress)
        await impersonate(
          clientOf(options.impersonateAddress, first.id),
          options.impersonateAddress,
        );
      return start(first);
    },
    logout: forget,
    subscribe: (onChange) =>
      watchDevPrivateKey(() => {
        const privateKey = getStoredKey();
        if (!current || current.privateKey === privateKey) return;
        if (privateKey) {
          void open(current.chainId).then(onChange);
        } else {
          void forget();
          onChange(null);
        }
      }),
  };
}
