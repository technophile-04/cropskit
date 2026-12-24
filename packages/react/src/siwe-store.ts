import { CropsKitError, normalizeError, type WalletState } from "@cropskit/core";
import type { SiweAdapter, SiwePayload } from "@cropskit/core/siwe";
import { type Address, isHex, numberToHex } from "viem";
import { createSiweMessage, parseSiweMessage, validateSiweMessage } from "viem/siwe";
import type { Config, Connector } from "wagmi";
import { signMessage } from "wagmi/actions";
import { type Answer, createFlow } from "./use-connect-flow.ts";
import { readWallet, watchWallet } from "./use-wallet.ts";

/** Whether the connected account is signed in to the app's server. */
export type SiweState =
  /** Not known yet, or signing out. */
  | { status: "loading" }
  /** There is no wallet to sign in with. */
  | { status: "disconnected" }
  | { status: "signed-out" }
  /** Waiting for the user to sign, or for the server. */
  | { status: "signing" }
  | { status: "failed"; error: CropsKitError }
  | { status: "signed-in"; address: Address };

export type SignInOptions = {
  /**
   * A wallet to connect first. If it can, it connects and signs in at once (ERC-7846). Otherwise it
   * asks the user twice. A wallet that shows a pairing code has to be connected before.
   */
  connector?: Connector;
  /** A line for the user to read in the wallet. */
  statement?: string;
};

export type SiweStore = {
  read: () => SiweState;
  subscribe: (listener: () => void) => () => void;
  /** Does nothing while the user is signing in, or is signed in already. */
  signIn: (options?: SignInOptions) => void;
  /** Stops waiting for the user and the server, or dismisses a failure. */
  cancel: () => void;
  signOut: () => void;
};

/** How long the server may take over one request. Checking a smart account takes it a while. */
const SERVER_MS = 30_000;
/** How long the user may take to sign, as long as for connecting. */
const USER_MS = 5 * 60_000;

export const LOADING: SiweState = { status: "loading" };
const DISCONNECTED: SiweState = { status: "disconnected" };
const SIGNED_OUT: SiweState = { status: "signed-out" };

type Account = { address: Address; chainId: number; connector: Connector };

function accountOf(wallet: WalletState): Account | undefined {
  if (!("address" in wallet)) return undefined;
  const { address, connector } = wallet;
  return { address, connector, chainId: "chain" in wallet ? wallet.chain.id : wallet.chainId };
}
const keyOf = ({ address, chainId, connector }: Account): string =>
  [connector.uid, address, chainId].join();
const isSame = (a: string | undefined, b: string | undefined): boolean =>
  a?.toLowerCase() === b?.toLowerCase();

/** Runs `work`, and stops waiting for it when it takes too long or when `parent` aborts. */
async function inTime<T>(
  ms: number,
  parent: AbortSignal | undefined,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  parent?.throwIfAborted();
  const step = new AbortController();
  const { signal } = step;
  const stop = (): void => step.abort(parent?.reason);
  parent?.addEventListener("abort", stop);
  const timer = setTimeout(
    () => step.abort(new DOMException("There was no answer in time.", "TimeoutError")),
    ms,
  );
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
      work(signal).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", stop);
  }
}

/** Has the server do something, and reports whatever goes wrong with it as `E_SIGN_IN_FAILED`. */
async function server<T>(
  parent: AbortSignal | undefined,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  try {
    // `async`, because an adapter can also throw right away.
    return await inTime(SERVER_MS, parent, async (signal) => work(signal));
  } catch (cause) {
    throw new CropsKitError("E_SIGN_IN_FAILED", { cause });
  }
}

/** The wallet's answer to `signInWithEthereum`, if that is what we asked for. */
function readPayload(
  answer: unknown,
  expected: { address: Address; domain: string; nonce: string },
): SiwePayload | undefined {
  const { message, signature } = Object(answer);
  if (typeof message !== "string" || !isHex(signature)) return undefined;
  const isOurs = validateSiweMessage({ message: parseSiweMessage(message), ...expected });
  return isOurs ? { message, signature } : undefined;
}

/** Connects a wallet, and resolves to what it answered to `signInWithEthereum`. */
async function connectWith(
  flow: ReturnType<typeof createFlow>,
  connector: Connector,
  signInWithEthereum: object,
  signal: AbortSignal,
): Promise<unknown> {
  signal.throwIfAborted();
  let signed: unknown;
  const askWallet = async (): Promise<Answer> => {
    const parameters = { capabilities: { signInWithEthereum }, withCapabilities: true };
    const { accounts, chainId } = await connector.connect(parameters);
    // Wallets that do not know about capabilities answer with bare addresses.
    const list: readonly (Address | { address: Address; capabilities?: unknown })[] = accounts;
    const [first] = list;
    if (typeof first === "object") signed = Object(first.capabilities).signInWithEthereum;
    const addresses = list.map((account) =>
      typeof account === "object" ? account.address : account,
    );
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it has the same accounts, of which there is at least one.
    return { accounts: addresses as unknown as Answer["accounts"], chainId };
  };
  signal.addEventListener("abort", flow.cancel);
  try {
    await new Promise<void>((resolve, reject) => {
      const stop = flow.subscribe(() => {
        const attempt = flow.read();
        if (attempt.status === "pending") return;
        stop();
        if (attempt.status === "failed") reject(attempt.error);
        else resolve();
      });
      flow.connect(connector, { askWallet });
    });
  } finally {
    signal.removeEventListener("abort", flow.cancel);
  }
  signal.throwIfAborted();
  return signed;
}

function createSiweStore(config: Config, adapter: SiweAdapter): SiweStore {
  const flow = createFlow(config);
  const listeners = new Set<() => void>();
  let state = LOADING;
  /** Which connection `state` is about, to notice when `wagmi` has another one. */
  let shown: string | undefined;
  let isWatching = false;
  /** Whose session the server has, as far as we know. */
  let owner: string | undefined;
  /** What we are busy with. Only its outcome counts. */
  let current: AbortController | undefined;
  /** Settles when the server is done with everything before, since each step can change the cookie. */
  let before: Promise<unknown> = Promise.resolve();
  /** The wallet that we are connecting ourselves. */
  let joining: Connector | undefined;

  /** The connected account, as `wagmi` has it right now. */
  const connected = (): Account | undefined => accountOf(readWallet(config));
  const show = (next: SiweState): void => {
    state = next;
    for (const listener of listeners) listener();
  };
  /** What to show when nothing is going on. */
  const rest = (): SiweState => {
    const address = connected()?.address;
    if (!address) return DISCONNECTED;
    return isSame(owner, address) ? { status: "signed-in", address } : SIGNED_OUT;
  };
  /** Calls off what we are busy with. */
  const stop = (): void => {
    current?.abort(new DOMException("The sign-in was called off.", "AbortError"));
    current = undefined;
    joining = undefined;
  };
  /** Starts something in place of what we are busy with, and shows how it ends. */
  const start = (during: SiweState, work: (signal: AbortSignal) => Promise<unknown>): void => {
    stop();
    const run = new AbortController();
    current = run;
    show(during);
    before = before
      .then(async () => {
        run.signal.throwIfAborted();
        await work(run.signal);
        return undefined;
      })
      .catch(normalizeError)
      .then((error) => {
        if (current !== run) return;
        stop();
        show(error ? { status: "failed", error } : rest());
      });
  };

  /** Not something that can be called off: the session has to end, whatever the user does next. */
  const endSession = async (): Promise<void> => {
    const { signOut } = adapter;
    if (signOut) await server(undefined, () => signOut());
    owner = undefined;
  };
  const endSessionOfOthers = async (): Promise<void> => {
    // `onWallet` looks again once it is known whose wallet this is.
    if (readWallet(config).status === "loading") return;
    if (owner !== undefined && !isSame(owner, connected()?.address)) await endSession();
  };

  /** Finds out whether the account is signed in. */
  const check = ({ address, chainId }: Account): void =>
    start(isSame(owner, address) ? rest() : LOADING, async (signal) => {
      await endSessionOfOthers();
      const { getSession } = adapter;
      if (!getSession) return;
      try {
        const session = await server(signal, (step) =>
          getSession({ address, chainId, signal: step }),
        );
        owner = session?.address;
      } catch (error) {
        // Being offline for a moment does not sign anybody out.
        if (!isSame(owner, address)) throw error;
      }
      await endSessionOfOthers();
    });

  const signIn = async (
    signal: AbortSignal,
    { connector, statement }: SignInOptions,
  ): Promise<void> => {
    const page = {
      domain: window.location.host,
      uri: window.location.origin,
      version: "1",
    } as const;
    const last = connected();
    const isNew = connector !== undefined && connector.uid !== last?.connector.uid;
    const known = isNew ? undefined : last;
    /** The connected account, on a chain that the server can check it on. */
    const signer = (): Account => {
      const account = connected();
      if (!account) throw new CropsKitError("E_SESSION_EXPIRED");
      const { chainId } = account;
      if (config.chains.some(({ id }) => id === chainId)) return account;
      throw new CropsKitError("E_UNSUPPORTED_CHAIN");
    };
    if (!isNew) signer();

    const chainId = known?.chainId ?? config.chains[0].id;
    const fields = { ...page, ...(statement !== undefined && { statement }) };
    const nonce = await server(signal, (step) =>
      adapter.getNonce({ ...(known && { address: known.address }), chainId, signal: step }),
    );

    let payload: SiwePayload | undefined;
    let joined: Account | undefined;
    if (isNew) {
      joining = connector;
      const request = { ...fields, nonce, chainId: numberToHex(chainId) };
      const answer = await connectWith(flow, connector, request, signal);
      joined = connected();
      if (joined) payload = readPayload(answer, { ...page, address: joined.address, nonce });
    }
    const verify = async (signed: SiwePayload, { address }: Account, on: number): Promise<void> => {
      let isValid: boolean;
      try {
        isValid = await server(signal, (step) =>
          adapter.verify({ ...signed, address, chainId: on, signal: step }),
        );
      } catch (error) {
        // The server may have started a session after all, and nobody would know.
        await endSession();
        throw error;
      }
      if (!isValid) throw new CropsKitError("E_SIGN_IN_FAILED");
      owner = address;
    };
    if (payload && joined) return verify(payload, joined, chainId);

    const { address, connector: wallet, chainId: signedOn } = signer();
    let message: string;
    try {
      message = createSiweMessage({ ...fields, address, chainId: signedOn, nonce });
    } catch (cause) {
      // The only part that is not ours is the nonce.
      throw new CropsKitError("E_SIGN_IN_FAILED", { cause });
    }
    const signature = await inTime(USER_MS, signal, () =>
      signMessage(config, { account: address, connector: wallet, message }),
    );
    return verify(
      { message, signature },
      { address, connector: wallet, chainId: signedOn },
      signedOn,
    );
  };

  const onWallet = (): void => {
    const wallet = readWallet(config);
    if (wallet.status === "loading") {
      // `wagmi` is reconnecting. Whatever comes of it differs from this, so it gets checked.
      if (shown) shown = "loading";
      return;
    }
    const last = shown;
    const account = accountOf(wallet);
    shown = account && keyOf(account);
    if (!account) {
      if (last) start(DISCONNECTED, () => endSessionOfOthers().catch(() => {}));
      else if (state.status === "loading" && !current) show(DISCONNECTED);
      return;
    }
    if (joining?.uid === account.connector.uid) joining = undefined;
    else if (shown !== last) check(account);
  };

  return {
    read: () => state,
    subscribe(listener) {
      listeners.add(listener);
      if (!isWatching) {
        isWatching = true;
        // For as long as the page lasts, so that a session also ends when this hook is out of sight.
        watchWallet(config, onWallet);
        onWallet();
      }
      return () => void listeners.delete(listener);
    },
    signIn(options = {}) {
      const { status } = state;
      const account = connected();
      const isNew = options.connector && options.connector.uid !== account?.connector.uid;
      if (status === "signing" || status === "loading") return;
      if (!isNew && (status === "signed-in" || !account)) return;
      start({ status: "signing" }, async (signal) => {
        try {
          await signIn(signal, options);
        } catch (error) {
          // The wallet may have connected with another account before it went wrong.
          await endSessionOfOthers();
          throw error;
        }
      });
    },
    cancel() {
      if (state.status !== "signing" && state.status !== "failed") return;
      stop();
      show(rest());
    },
    signOut: () => start(LOADING, endSession),
  };
}

/** By the config and the adapter, so that all who use the same ones share an attempt. */
const stores = new WeakMap<Config, WeakMap<SiweAdapter, SiweStore>>();

export function siweStoreOf(config: Config, adapter: SiweAdapter): SiweStore {
  const known = stores.get(config) ?? new WeakMap<SiweAdapter, SiweStore>();
  stores.set(config, known);
  const store = known.get(adapter) ?? createSiweStore(config, adapter);
  known.set(adapter, store);
  return store;
}
