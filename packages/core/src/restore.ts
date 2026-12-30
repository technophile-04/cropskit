import { type Config, type Connection, type Connector, watchConnectors } from "@wagmi/core";
import { shareClient } from "./app-transport.ts";
import { EXPIRED, withDeadline } from "./deadline.ts";
import type { CoreEnv } from "./env.ts";
import { CropsKitError } from "./errors.ts";
import { isLive } from "./wallet-state.ts";

export type SessionOptions = {
  /** How long one wallet may take to respond before it is given up on. Defaults to 3 seconds. */
  deadlineMs?: number;
  /** Source of time. Only tests need to set it. */
  env?: CoreEnv;
};

export type RestoreOptions = SessionOptions & {
  /** Restores every authorized wallet instead of only the last-used one. */
  multiConnection?: boolean;
};

export type SessionFailure = { connector: Connector; error: CropsKitError };

/** Both are empty when there was nothing to restore, or when the user acted first. */
export type RestoreResult = {
  /** The first one is the current wallet. */
  restored: readonly Connector[];
  failures: readonly SessionFailure[];
};

/**
 * Set by a connector that wants to be asked on a first visit too. Only a wallet for development should.
 * It is asked in place of `isAuthorized`, and told whether this is a first visit, so that it need not
 * work that out again and come to another answer. Version 0.1.1 of `@cropskit/dev` has `true` here.
 * A registered symbol, because such a connector is in another package.
 */
const AUTO_CONNECT: unique symbol = Symbol.for("cropskit.autoConnect");
type AutoConnect = boolean | ((isFirstVisit: boolean) => Promise<boolean>);
const autoConnectOf = (connector: Connector & { [AUTO_CONNECT]?: AutoConnect }) =>
  connector[AUTO_CONNECT] ?? false;

/** In place of the id of a wallet that is not to be restored. A first visit has no id at all. */
const FORGOTTEN = "";
/** In place of an id that storage failed to give us. There may well be one. */
const UNREADABLE = Symbol("unreadable");

const restoring = new WeakMap<Config, { result: Promise<RestoreResult>; callOff: () => void }>();

/**
 * Reopens the wallet the user last connected, without ever opening wallet UI. Never rejects: a
 * wallet that hangs or throws is reported in `failures`, and the user ends up disconnected.
 *
 * Replaces `wagmi`'s `reconnect()`, which restores every authorized wallet and waits forever on one
 * that hangs. Turn that off with `reconnectOnMount={false}`. Safe to call more than once.
 */
export function restoreSession(
  config: Config,
  options: RestoreOptions = {},
): Promise<RestoreResult> {
  const running = restoring.get(config);
  if (running) return running.result;
  const calledOff = new AbortController();
  const result = runRestore(config, options, calledOff.signal).finally(() =>
    restoring.delete(config),
  );
  restoring.set(config, { result, callOff: () => calledOff.abort() });
  return result;
}

async function runRestore(
  config: Config,
  options: RestoreOptions,
  signal: AbortSignal,
): Promise<RestoreResult> {
  shareClient(config);
  // Writing state before `wagmi` has read its storage would overwrite the stored session.
  await withDeadline(hydrated(config), options);
  const recentId = await withDeadline(readRecentId(config), options);

  const { status, connections } = config.state;
  const hasActed =
    signal.aborted || status === "connecting" || [...connections.values()].some(isLiveConnection);
  const isUnreadable = recentId === UNREADABLE;
  const isFirstVisit = isUnreadable || recentId === null || recentId === undefined;
  const eager = isFirstVisit ? config.connectors.filter(autoConnectOf) : [];
  const hasRecent = typeof recentId === "string" && recentId !== FORGOTTEN;
  if (hasActed || (!hasRecent && eager.length === 0)) {
    settle(config, []);
    return { restored: [], failures: [] };
  }
  config.setState((state) => ({ ...state, status: "reconnecting" }));

  const recent = hasRecent && (await withDeadline(discovered(config, recentId), options));
  const candidates = recent === EXPIRED || !recent ? [...eager] : [recent];
  if (options.multiConnection && hasRecent)
    candidates.push(...config.connectors.filter((connector) => connector !== recent));

  const failures: SessionFailure[] = [];
  const reopened = await Promise.all(
    candidates.map(async (connector) => {
      try {
        const ask = isFirstVisit || connector === recent ? autoConnectOf(connector) : false;
        const isAuthorized =
          typeof ask === "function"
            ? () => ask(isFirstVisit)
            : (): Promise<boolean> => connector.isAuthorized();
        const connection = await reopen(connector, isAuthorized, options);
        if (connection !== EXPIRED) return connection;
        failures.push({ connector, error: new CropsKitError("E_RECONNECT_TIMEOUT") });
      } catch (cause) {
        failures.push({
          connector,
          error: new CropsKitError("E_SESSION_RESTORE_FAILED", { cause }),
        });
      }
      return undefined;
    }),
  );

  // `injected()` and an announced wallet can be two connectors for one provider.
  const providers = new Set<unknown>();
  const unique = reopened.filter((session) => {
    if (!session || providers.has(session.provider)) return false;
    return providers.add(session.provider);
  });
  const restored = settle(
    config,
    unique.flatMap((session) => session?.connection ?? []),
  );
  const [first] = restored;
  // What we could not read may be another wallet, which the user finds again next time.
  if (isFirstVisit && !isUnreadable && first)
    await withDeadline(remember(config, first.connector, signal), options);
  return { restored: restored.map(({ connector }) => connector), failures };
}

/** Makes a wallet that connected by itself the last-used one, unless the user moves on meanwhile. */
async function remember(config: Config, { id, uid }: Connector, signal: AbortSignal) {
  await writeRecentId(config, id);
  const { connections, current } = config.state;
  if (current === uid && !signal.aborted) return;
  // Storage can be slow enough to have this land on top of what the user did, so that goes again.
  const chosen = current === null || current === uid ? undefined : connections.get(current);
  await writeRecentId(config, chosen?.connector.id ?? FORGOTTEN);
}

type Reopened = { connection: Connection; provider: unknown };

/** Reopens one wallet if it still recognises this site, all within one deadline. */
async function reopen(
  connector: Connector,
  isAuthorized: () => Promise<boolean>,
  options: SessionOptions,
): Promise<Reopened | undefined | typeof EXPIRED> {
  let expired = false;
  const work = async (): Promise<Reopened | undefined> => {
    // A wallet that answers late must not be reopened behind the user's back.
    if (!(await isAuthorized()) || expired) return undefined;
    const { accounts, chainId } = await connector.connect({ isReconnecting: true });
    const [first, ...rest] = accounts;
    if (!first) return undefined;
    const provider = await connector.getProvider();
    return { connection: { accounts: [first, ...rest], chainId, connector }, provider };
  };
  const result = await withDeadline(work(), options);
  expired = result === EXPIRED;
  return result;
}

/**
 * Ends every connection, whatever state the wallets are in. Never rejects: a wallet that fails to
 * log out is reported in `failures`, and its session is not restored on the next visit.
 */
export async function disconnectWallet(
  config: Config,
  options: SessionOptions = {},
): Promise<{ failures: readonly SessionFailure[] }> {
  const { connections, status } = config.state;
  const running = restoring.get(config);
  const wasRestoring = running !== undefined || status === "reconnecting";
  // Calls off the restore now, or it could finish while a slow wallet is still logging out.
  running?.callOff();
  if (status === "reconnecting") config.setState((state) => ({ ...state, status: "disconnected" }));
  const ended = new Set(connections.keys());
  const connectors = [...connections.values()].flatMap(({ connector }) => {
    // A stored connection that is still being restored has only the id of its connector.
    const live = isLive(connector)
      ? connector
      : config.connectors.find(({ id }) => id === connector.id);
    return live ?? [];
  });

  const failures: SessionFailure[] = [];
  await Promise.all(
    connectors.map(async (connector) => {
      try {
        if ((await withDeadline(connector.disconnect(), options)) !== EXPIRED) return;
        failures.push({ connector, error: new CropsKitError("E_DISCONNECT_FAILED") });
      } catch (cause) {
        failures.push({ connector, error: new CropsKitError("E_DISCONNECT_FAILED", { cause }) });
      }
    }),
  );
  // These wallets may still recognise the site, so a reload must not go back to them.
  if (failures.length > 0 || wasRestoring)
    await withDeadline(writeRecentId(config, FORGOTTEN), options);

  for (const connector of connectors) follow(config, connector, false);
  config.setState((state) => {
    const kept = new Map([...state.connections].filter(([uid]) => !ended.has(uid)));
    const [next] = kept.keys();
    return kept.size > 0
      ? { ...state, connections: kept, current: pick(kept, state.current) ?? next ?? null }
      : { ...state, connections: kept, current: null, status: "disconnected" };
  });
  return { failures };
}

/**
 * Finishes a restore by making `sessions` the live connections. If the user connected or
 * disconnected meanwhile, their choice stands and only leftover placeholders are removed.
 */
function settle(config: Config, sessions: readonly Connection[]): readonly Connection[] {
  const { connections, status } = config.state;
  if (status === "reconnecting") {
    for (const { connector } of sessions) follow(config, connector, true);
    config.setState((state) => ({
      ...state,
      connections: new Map(sessions.map((session) => [session.connector.uid, session])),
      current: sessions[0]?.connector.uid ?? null,
      status: sessions.length > 0 ? "connected" : "disconnected",
    }));
    return sessions;
  }

  const live = new Map([...connections].filter(([, session]) => isLiveConnection(session)));
  // Every write to `wagmi`'s state reaches storage, so skip it when there is nothing to remove.
  if (live.size < connections.size)
    config.setState((state) => {
      const current = pick(live, state.current);
      const isStale = state.status === "connected" && current === null;
      return {
        ...state,
        connections: live,
        current,
        status: isStale ? "disconnected" : state.status,
      };
    });
  return [];
}

const isLiveConnection = ({ connector }: Connection): boolean => isLive(connector);

const pick = (connections: Map<string, Connection>, uid: string | null): string | null =>
  uid !== null && connections.has(uid) ? uid : null;

/** Subscribes `wagmi` to a connector the way its own `connect` and `disconnect` actions do. */
function follow(config: Config, { emitter }: Connector, on: boolean): void {
  /* oxlint-disable no-underscore-dangle, typescript/unbound-method -- `wagmi` only exposes these handlers here, and `off` needs the very same functions. */
  const { change, connect, disconnect } = config._internal.events;
  /* oxlint-enable no-underscore-dangle, typescript/unbound-method */
  emitter.off("connect", connect);
  emitter.off("change", change);
  emitter.off("disconnect", disconnect);
  if (on) {
    emitter.on("change", change);
    emitter.on("disconnect", disconnect);
  } else emitter.on("connect", connect);
}

type Persist = { hasHydrated(): boolean; onFinishHydration(run: () => void): unknown };

/** Resolves once `wagmi` has loaded its stored state. With `ssr: true` that is after mount. */
async function hydrated(config: Config): Promise<void> {
  // Typed by hand: `wagmi` declares a store that always persists, but `storage: null` leaves it out.
  // oxlint-disable-next-line no-underscore-dangle -- `wagmi` has no public hydration signal.
  const { persist }: { persist?: Persist } = config._internal.store;
  if (!persist || persist.hasHydrated()) return;
  await new Promise<void>((resolve) => void persist.onFinishHydration(resolve));
}

async function readRecentId(
  config: Config,
): Promise<string | null | undefined | typeof UNREADABLE> {
  try {
    return await config.storage?.getItem("recentConnectorId");
  } catch {
    return UNREADABLE;
  }
}

async function writeRecentId(config: Config, id: string): Promise<void> {
  try {
    await config.storage?.setItem("recentConnectorId", id);
  } catch {
    // Storage that cannot be written cannot restore a session either.
  }
}

/** The connector with this id, waiting for its extension to announce itself if need be. */
async function discovered(config: Config, id: string): Promise<Connector | undefined> {
  const find = (): Connector | undefined => config.connectors.find((known) => known.id === id);
  const known = find();
  // oxlint-disable-next-line no-underscore-dangle -- without EIP-6963 there is nothing to wait for.
  if (known || !config._internal.mipd) return known;
  return new Promise((resolve) => {
    const unwatch = watchConnectors(config, {
      onChange() {
        const connector = find();
        if (!connector) return;
        unwatch();
        resolve(connector);
      },
    });
  });
}
