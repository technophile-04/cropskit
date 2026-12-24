import type { WalletSession } from "@cropskit/core/session";
import { createSessionHandle } from "./session-handle.ts";

type EIP1193Provider = Awaited<ReturnType<WalletSession["login"]>>;

/** What a vendor's hooks return right now. */
export type HookState<Wallet> = {
  /** `undefined` while the vendor is still finding out, `null` when nobody is logged in. */
  wallet: Wallet | null | undefined;
  /** Opens the vendor's login. Whatever it throws or rejects with ends the login. */
  login: () => void | Promise<unknown>;
  logout: () => void | Promise<unknown>;
};

/* oxlint-disable typescript/no-explicit-any -- the arguments depend on the method and the event. */
/** Any EIP-1193 provider. Every vendor types its own a little differently. */
export type VendorProvider = {
  request(request: { method: string; params?: any }): Promise<any>;
  on(event: string, listener: (...args: any[]) => void): unknown;
  removeListener(event: string, listener: (...args: any[]) => void): unknown;
};
/* oxlint-enable typescript/no-explicit-any */

export type HookSessionOptions<Wallet> = {
  /** The id of the connector. */
  id: string;
  /** Tells wallets apart, because hooks return new objects for the same one. */
  keyOf: (wallet: Wallet) => string;
  /** Opens the wallet's provider. Call `wallet` whenever you need what the hook returned last. */
  toProvider: (wallet: () => Wallet) => VendorProvider | Promise<VendorProvider>;
};

/** A Wallet Session for `sessionConnector`, kept up to date by a component below the vendor's. */
export type HookSession<Wallet> = WalletSession & {
  /** Call it from an effect, each time the hooks return something new. */
  set: (state: HookState<Wallet>) => void;
  /** Ends the login under way, if any. Leave out the reason when the user closed the window. */
  refuse: (reason?: unknown) => void;
  /** Whether this page is where a login that redirected comes back to. Ask before the first `set`. */
  isReturning: () => boolean;
};

/** How long the vendor may take to load, or to log out. A login takes as long as the user does. */
const PATIENCE_MS = 10_000;

/** Runs `wait` until it is out of patience. Then it rejects with a `TimeoutError` of this message. */
async function inTime<T>(message: string, wait: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const deadline = new AbortController();
  const timer = setTimeout(
    () => deadline.abort(new DOMException(message, "TimeoutError")),
    PATIENCE_MS,
  );
  try {
    return await wait(deadline.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Turns what a vendor's hooks return into a Wallet Session. */
export function createHookSession<Wallet>({
  id,
  keyOf,
  toProvider,
}: HookSessionOptions<Wallet>): HookSession<Wallet> {
  type State = HookState<Wallet>;
  type Settled = State & { wallet: Wallet | null };
  type LoggedIn = State & { wallet: Wallet };
  type Opened = { key: string; wallet: Wallet; provider?: Promise<EIP1193Provider> };

  const handle = createSessionHandle<State>();
  const listeners = new Set<(provider: EIP1193Provider | null) => void>();
  /** The user's wallet, `null` for none, or `undefined` until the vendor first said which. */
  let opened: Opened | null | undefined;
  let attempt: AbortController | undefined;

  const isSettled = (state: State): state is Settled => state.wallet !== undefined;
  const isLoggedIn = (state: State): state is LoggedIn => Boolean(state.wallet);
  const loaded = (): Promise<Settled> =>
    inTime(
      `${id} did not load. Render the adapter's Provider inside the vendor's own provider.`,
      (signal) => handle.until(isSettled, { signal }),
    );

  function open(wallet: Wallet): Promise<EIP1193Provider> {
    const key = keyOf(wallet);
    const current: Opened = opened?.key === key ? opened : { key, wallet };
    opened = current;
    if (!current.provider) {
      const opening = (async () => toProvider(() => current.wallet))();
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same thing, typed per method by viem.
      current.provider = opening;
      opening.catch(() => delete current.provider);
    }
    return current.provider;
  }

  /** Logins often redirect to another page, so whether one is under way has to survive that. */
  const pendingKey = `cropskit.${id}.login`;
  function notePending(pending: boolean): void {
    try {
      if (pending) window.sessionStorage.setItem(pendingKey, "1");
      else window.sessionStorage.removeItem(pendingKey);
    } catch {
      // Then the user has to press connect again after the redirect.
    }
  }
  function isReturning(): boolean {
    try {
      return window.sessionStorage.getItem(pendingKey) !== null;
    } catch {
      return false;
    }
  }

  function report(wallet: Wallet | null): void {
    if (!wallet) {
      for (const listener of Array.from(listeners)) listener(null);
      return;
    }
    const reported = opened;
    open(wallet).then(
      (provider) => {
        if (opened !== reported) return;
        for (const listener of Array.from(listeners)) listener(provider);
      },
      // Connecting by hand runs into the same problem, and has somewhere to show it.
      () => {},
    );
  }

  return {
    set(state) {
      const { wallet } = state;
      if (wallet === undefined) {
        handle.set(state);
        return;
      }
      const before = opened;
      const key = wallet && keyOf(wallet);
      if (wallet && before && before.key === key) before.wallet = wallet;
      else opened = wallet && { key: keyOf(wallet), wallet };
      handle.set(state);

      const isFirst = before === undefined;
      const returned = isFirst && attempt === undefined && isReturning();
      if (returned) notePending(false);
      // What the page starts with is up to the restore, which knows which wallet the user wants.
      if (isFirst ? returned && wallet : before?.key !== (key ?? undefined)) report(wallet);
    },
    refuse(reason = new DOMException("The user closed the login.", "AbortError")) {
      attempt?.abort(reason);
    },
    isReturning,
    async restore() {
      const { wallet } = await handle.until(isSettled);
      return wallet && open(wallet);
    },
    async login() {
      attempt?.abort();
      const current = new AbortController();
      attempt = current;
      const { signal } = current;
      try {
        const { wallet, login } = await loaded();
        signal.throwIfAborted();
        if (wallet) return await open(wallet);
        notePending(true);
        const loggedIn = handle.until(isLoggedIn, { signal });
        const failed = (async () => login())().then(() => loggedIn);
        return await open((await Promise.race([loggedIn, failed])).wallet);
      } finally {
        current.abort();
        if (attempt === current) {
          attempt = undefined;
          notePending(false);
        }
      }
    },
    async logout() {
      attempt?.abort();
      const { wallet, logout } = await loaded();
      if (!wallet) return;
      await logout();
      await inTime(`${id} did not log the user out.`, (signal) =>
        handle.until((state) => state.wallet === null, { signal }),
      );
    },
    subscribe(onChange) {
      // A server creates configs for each request, and never renders the component that calls `set`.
      if (typeof window === "undefined") return () => {};
      listeners.add(onChange);
      return () => void listeners.delete(onChange);
    },
  };
}
