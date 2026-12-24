import { ConnectorUnavailableReconnectingError, type CreateConnectorFn } from "@wagmi/core";
import { type Address, type EIP1193Provider, UserRejectedRequestError } from "viem";
import { EXPIRED, withDeadline } from "./deadline.ts";
import { accountsOf, chainIdOf, codeOf, connected, toError } from "./eip1193.ts";
import { ProviderHolder } from "./provider-holder.ts";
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
   * an `AbortError` or an error with code 4001. `chainId` is the chain that the app wants to be on.
   */
  login(options?: { chainId?: number | undefined }): Promise<EIP1193Provider>;
  /**
   * Logs the user out of the vendor, within 15 seconds. Also called when nobody is logged in, or
   * during a login.
   */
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

async function logIn(login: () => Promise<EIP1193Provider>): Promise<Signer> {
  try {
    const provider = await login();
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

/** Longer than `createHookSession` waits, because its error says more. */
const LOGOUT_MS = 15_000;
/** How far apart a vendor may report a login and answer the call that started it. */
const ECHO_MS = 1_000;

/**
 * What an adapter can add to the options of `connect`: a login for this attempt only. It runs even
 * when the user is logged in, because it asks for something that their session does not have.
 */
type OwnLogin = { login?: () => Promise<EIP1193Provider> };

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
    /** A login in the vendor's own UI that is still being looked into. */
    let reported: EIP1193Provider | undefined;
    let lookup: Promise<Signer | undefined> | undefined;
    /** Our last login, until we are done with its answer. It can outlast its attempt. */
    let loggingIn: Promise<unknown> | undefined;
    /** Our latest attempt, while it is under way. An older one that hangs does not count. */
    let attempting: Promise<unknown> | undefined;
    /** Our latest logout, for as long as we wait for it. */
    let loggingOut: Promise<unknown> | undefined;
    const held = new ProviderHolder({
      chains,
      emitter,
      calledOff,
      onLost: () => (reported = undefined),
    });

    async function look(): Promise<(Signer & { chosen: number }) | undefined> {
      const asked = held.generation;
      try {
        const answer = held.provider ?? (await session.restore());
        // What the vendor reported in the meantime is more recent than its answer.
        const provider = asked === held.generation ? answer : (held.provider ?? reported);
        const chosen = held.generation;
        const accounts = provider ? await accountsOf(provider) : [];
        return provider && accounts.length > 0 ? { provider, accounts, chosen } : undefined;
      } catch {
        return undefined;
      }
    }

    /** The session that exists already, if any. Never rejects, never opens UI, always ends. */
    function find(): Promise<Signer | undefined> {
      lookup ??= withDeadline(look(), { deadlineMs: restoreTimeoutMs })
        .then((found) => {
          if (found === EXPIRED || !found) return undefined;
          if (found.chosen !== held.generation && found.provider !== held.provider)
            return undefined;
          held.provider = found.provider;
          return found;
        })
        .finally(() => {
          lookup = undefined;
        });
      return lookup;
    }

    async function logInUnless(
      signal: AbortSignal,
      login: () => Promise<EIP1193Provider>,
    ): Promise<Signer> {
      const signer = await logIn(login);
      if (!signal.aborted) return signer;
      // The user logged in after all, and nobody is waiting for it any more.
      if (!held.provider && !attempting) await disconnect();
      throw signal.reason;
    }

    async function disconnect(): Promise<void> {
      reported = undefined;
      attempting = undefined;
      held.end();
      const work = withDeadline(session.logout(), { deadlineMs: LOGOUT_MS });
      loggingOut = work;
      try {
        if ((await work) === EXPIRED)
          throw new DOMException(`${name} did not log the user out in time.`, "TimeoutError");
      } finally {
        if (loggingOut === work) loggingOut = undefined;
      }
    }

    /** Follows a login, account switch or logout that happened in the vendor's own UI. */
    async function onSessionChange(next: EIP1193Provider | null): Promise<void> {
      if (next === held.provider) return;
      if (!next) {
        // Always news: our own logout lets go of the provider before the vendor hears of it.
        reported = undefined;
        held.generation += 1;
        if (held.provider) held.methods.onDisconnect();
        return;
      }
      // What we do ourselves is not news.
      if (attempting || loggingOut) return;
      // Also outdates a login that is still being looked into below.
      const asked = (held.generation += 1);
      reported = next;
      try {
        // It can be a login of ours that was called off. Then `logInUnless` ends it.
        if (loggingIn) await withDeadline(loggingIn, { deadlineMs: ECHO_MS });
        const [accounts, chainId] = await Promise.all([accountsOf(next), chainIdOf(next)]);
        if (asked !== held.generation || attempting || accounts.length === 0) return;
        const event = held.stopListening ? "change" : "connect";
        held.take(next);
        emitter.emit(event, { accounts, chainId });
        // `wagmi` notes this only for its own `connect`, and without it a reload would forget.
        await storage?.setItem("recentConnectorId", id);
      } catch {
        // A provider that cannot answer is not a session. The user can still connect by hand.
      }
    }

    return {
      ...held.methods,
      id,
      name,
      icon,
      type: "session",
      async setup() {
        session.subscribe((next) => void onSessionChange(next));
      },
      async connect(options = {}) {
        const { login: ownLogin }: typeof options & OwnLogin = options;
        const attempt = held.attempt(async (signal) => {
          let signer = ownLogin ? undefined : await find();
          signal.throwIfAborted();
          if (!signer) {
            if (options.isReconnecting)
              throw new ConnectorUnavailableReconnectingError({ connector: { name } });
            // It has no accounts any more, so that it ends is no reason to call off the login.
            if (!ownLogin) held.release();
            const login = logInUnless(signal, ownLogin ?? (() => session.login(options)));
            loggingIn = login.catch(() => undefined);
            signer = await login;
          }
          const { provider, accounts } = signer;
          held.take(provider);
          return connected(provider, accounts, chains, options);
        });
        attempting = attempt;
        try {
          return await attempt;
        } finally {
          if (attempting === attempt) attempting = undefined;
        }
      },
      disconnect,
      isAuthorized: async () => (await find()) !== undefined,
    };
  };
  return wallet(connectorFn, { presents: "external", ...meta });
}
