import {
  ConnectorUnavailableReconnectingError,
  type CreateConnectorFn,
  ProviderNotFoundError,
} from "@wagmi/core";
import { type Address, type EIP1193Provider, getAddress, UserRejectedRequestError } from "viem";
import { EXPIRED, withDeadline } from "./deadline.ts";
import {
  accountsOf,
  chainIdOf,
  codeOf,
  connected,
  listen,
  switchChain,
  toError,
} from "./eip1193.ts";
import { wallet, type WalletMeta } from "./wallet-meta.ts";

/**
 * Wallet Session: the login that an authentication product such as an embedded wallet keeps for the
 * user. `sessionConnector` decides when each method is called.
 */
export type WalletSession = {
  /** The provider of a user who is still logged in, or `null`. Must never open any UI. */
  restore(): Promise<EIP1193Provider | null>;
  /**
   * Opens the vendor's UI and resolves once the user has a wallet. When they close it, reject with
   * an `AbortError` or an error with code 4001.
   */
  login(): Promise<EIP1193Provider>;
  /** Logs the user out of the vendor. Also called when nobody is logged in, or during a login. */
  logout(): Promise<void>;
  /**
   * Reports logins and logouts that did not come from this connector, with `null` for a logout.
   * Do not report the current state on subscribing. Returns a function that stops it.
   */
  subscribe(onChange: (provider: EIP1193Provider | null) => void): () => void;
};

export type SessionConnectorOptions = {
  /** The id of the connector. Keep it the same between releases, or users are logged out. */
  id: string;
  /** Shown in the picker. */
  name: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
  session: WalletSession;
  /** How long `restore` may take before the user counts as logged out. Defaults to 3 seconds. */
  restoreTimeoutMs?: number;
  /** Wallet Metadata. `presents` defaults to `"external"`, because a login opens the vendor's UI. */
  meta?: WalletMeta;
};

type SessionConnectorFn = CreateConnectorFn<
  EIP1193Provider | undefined,
  Record<string, unknown>,
  { recentConnectorId: string }
>;
type Signer = { provider: EIP1193Provider; accounts: readonly Address[] };

async function logIn(session: WalletSession): Promise<Signer> {
  try {
    const provider = await session.login();
    return { provider, accounts: await accountsOf(provider) };
  } catch (error) {
    const isCancelled =
      codeOf(error) === UserRejectedRequestError.code ||
      (error instanceof Error && error.name === "AbortError");
    throw isCancelled ? new UserRejectedRequestError(toError(error)) : error;
  }
}

const calledOff = (): UserRejectedRequestError =>
  new UserRejectedRequestError(new Error("Disconnected before the login finished."));

/**
 * Session Connector: turns any Wallet Session into a `wagmi` connector. Connecting reuses the
 * session if there is one and logs in if not, and disconnecting also logs out of the vendor.
 */
export function sessionConnector({
  id,
  name,
  icon,
  session,
  restoreTimeoutMs = 3_000,
  meta,
}: SessionConnectorOptions): CreateConnectorFn<EIP1193Provider | undefined> {
  const connectorFn: SessionConnectorFn = ({ chains, emitter, storage }) => {
    let provider: EIP1193Provider | undefined;
    /** Set for as long as `wagmi` has a connection to `provider`. */
    let stopListening: (() => void) | undefined;
    let lookup: Promise<Signer | undefined> | undefined;
    /** How many of our own logins and logouts are under way. Their echoes are not news. */
    let busy = 0;
    /** Changes whenever a session starts or ends, which makes answers under way outdated. */
    let turn = 0;
    /** A login in the vendor's own UI that is still being looked into. */
    let reported: EIP1193Provider | undefined;
    /** Counts calls to `disconnect`, which call off a login under way. */
    let logouts = 0;

    function release(): void {
      turn += 1;
      provider = undefined;
      reported = undefined;
      stopListening?.();
      stopListening = undefined;
    }

    async function whileBusy<T>(work: () => Promise<T>): Promise<T> {
      busy += 1;
      try {
        return await work();
      } finally {
        busy -= 1;
      }
    }

    async function look(): Promise<Signer | undefined> {
      const asked = turn;
      try {
        const answer = provider ?? (await session.restore());
        // What the vendor reported in the meantime is more recent than its answer.
        const found = asked === turn ? answer : (provider ?? reported);
        const chosen = turn;
        const accounts = found ? await accountsOf(found) : [];
        if (!found || accounts.length === 0) return undefined;
        return chosen === turn || found === provider ? { provider: found, accounts } : undefined;
      } catch {
        return undefined;
      }
    }

    /** The session that exists already, if any. Never rejects, never opens UI, always ends. */
    function find(): Promise<Signer | undefined> {
      lookup ??= withDeadline(look(), { deadlineMs: restoreTimeoutMs })
        .then((found) => {
          if (found === EXPIRED) return undefined;
          provider ??= found?.provider;
          return found;
        })
        .finally(() => {
          lookup = undefined;
        });
      return lookup;
    }

    /** Follows a login, account switch or logout that happened in the vendor's own UI. */
    async function onSessionChange(next: EIP1193Provider | null): Promise<void> {
      if (busy > 0 || next === provider) return;
      // Also outdates a login that is still being looked into below.
      turn += 1;
      reported = next ?? undefined;
      if (!next) {
        if (provider) connector.onDisconnect();
        return;
      }
      const asked = turn;
      try {
        const [accounts, chainId] = await Promise.all([accountsOf(next), chainIdOf(next)]);
        if (asked !== turn || busy > 0 || accounts.length === 0) return;
        const event = stopListening ? "change" : "connect";
        release();
        provider = next;
        stopListening = listen(next, connector);
        emitter.emit(event, { accounts, chainId });
        // `wagmi` notes this only for its own `connect`, and without it a reload would forget.
        await storage?.setItem("recentConnectorId", id);
      } catch {
        // A provider that cannot answer is not a session. The user can still connect by hand.
      }
    }

    function ask(): EIP1193Provider {
      if (!provider) throw new ProviderNotFoundError();
      return provider;
    }

    const connector: ReturnType<SessionConnectorFn> = {
      id,
      name,
      icon,
      type: "session",
      async setup() {
        session.subscribe((next) => void onSessionChange(next));
      },
      connect: (options = {}) =>
        whileBusy(async () => {
          const asked = logouts;
          const found = await find();
          if (asked !== logouts) throw calledOff();
          if (!found && options.isReconnecting)
            throw new ConnectorUnavailableReconnectingError({ connector: { name } });
          const { provider: next, accounts } = found ?? (await logIn(session));
          if (asked !== logouts) {
            // The user logged in after all, and nobody is waiting for it any more.
            await session.logout();
            throw calledOff();
          }
          release();
          provider = next;
          stopListening = listen(next, connector);
          return connected(next, accounts, chains, options);
        }),
      async disconnect() {
        logouts += 1;
        release();
        await whileBusy(() => session.logout());
      },
      getAccounts: async () => accountsOf(ask()),
      getChainId: async () => chainIdOf(ask()),
      getProvider: async () => provider,
      isAuthorized: async () => (await find()) !== undefined,
      switchChain: async (options) => switchChain(ask(), chains, options),
      onAccountsChanged(accounts) {
        if (accounts.length === 0) connector.onDisconnect();
        else emitter.emit("change", { accounts: accounts.map((a) => getAddress(a)) });
      },
      onChainChanged(chainId) {
        emitter.emit("change", { chainId: Number(chainId) });
      },
      onDisconnect() {
        release();
        emitter.emit("disconnect");
      },
    };
    return connector;
  };
  return wallet(connectorFn, { presents: "external", ...meta });
}
