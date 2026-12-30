import { CropsKitError, normalizeError, projectWalletState } from "@cropskit/core";
import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Chain } from "viem";
import { type Config, type Connector, useChains, useConfig } from "wagmi";
import { switchChain } from "wagmi/actions";
import { useWallet } from "./use-wallet.ts";

export type NetworkSwitchOptions = {
  /** When to give up on the wallet. Defaults to 5 minutes, as long as a Connection Attempt gets. */
  timeoutMs?: number | undefined;
  /**
   * Called once for each switch that fails, with the error of the `failed` state. A switch that is
   * cancelled or forgotten did not fail. It may be a new function on every render.
   */
  onError?: ((error: CropsKitError) => void) | undefined;
};

export type NetworkSwitchState =
  | { status: "idle" }
  | { status: "pending"; targetChainId: number }
  | { status: "switched"; chainId: number }
  | { status: "failed"; targetChainId: number; error: CropsKitError };

export type NetworkSwitch = {
  state: NetworkSwitchState;
  /** Active configured chain, or `undefined` if disconnected or on an unsupported chain. */
  current: Chain | undefined;
  /** Every chain configured in `wagmi`. */
  chains: readonly Chain[];
  /** Requests a switch; resolves `true` when the wallet lands on `chainId`, `false` if ignored, cancelled, or failed. */
  switchTo: (chainId: number) => Promise<boolean>;
  /** Stops waiting (or clears a failure/switched state) back to `idle`. */
  cancel: () => void;
};

const IDLE: NetworkSwitchState = { status: "idle" };

/** Who is connected, and on which chain, whether or not the app knows that chain. */
function holderOf(config: Config) {
  const wallet = projectWalletState(config);
  if (!("address" in wallet)) return undefined;
  const { connector } = wallet;
  const chainId = wallet.status === "connected" ? wallet.chain.id : wallet.chainId;
  // Connectors spell the same address with and without the capitals of its checksum.
  return { address: wallet.address.toLowerCase(), connector, chainId };
}

/** Asks for a chain, and makes sure that `wagmi` hears of it. Rejects if the wallet stays put. */
async function requestChain(config: Config, connector: Connector, chainId: number): Promise<void> {
  await switchChain(config, { chainId, connector });
  const isStale = (): boolean => {
    const holder = holderOf(config);
    return holder?.connector.uid === connector.uid && holder.chainId !== chainId;
  };
  if (!isStale()) return;
  // Some wallets approve without a `chainChanged` event. `wagmi`'s injected connector does the
  // same for those, and other connectors leave it to the wallet.
  if ((await connector.getChainId()) === chainId) connector.emitter.emit("change", { chainId });
  if (isStale())
    throw new Error(`The wallet approved the switch, but did not move to chain ${chainId}.`);
}

/** The Network Switches of one caller, one at a time. */
function createSwitch(config: Config) {
  const listeners = new Set<() => void>();
  let state = IDLE;
  let isGone = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Stops looking at the wallet, which only a switch that is not `idle` does. */
  let unwatch: (() => void) | undefined;
  /** Tells whoever called `switchTo` last how it went. */
  let resolveSwitch: ((hasSwitched: boolean) => void) | undefined;

  const setState = (next: NetworkSwitchState): void => {
    state = next;
    if (next.status !== "pending") {
      clearTimeout(timer);
      resolveSwitch?.(next.status === "switched");
    }
    if (next.status === "idle") unwatch?.();
    for (const listener of listeners) listener();
  };
  const cancel = (): void => setState(IDLE);

  const switchTo = async (
    chainId: number,
    timeoutMs: number,
    onError: (error: CropsKitError) => void,
  ): Promise<boolean> => {
    const requester = holderOf(config);
    // While this one is pending, a second request would only stack prompts in the wallet. That does
    // not cover a prompt that is still open after `cancel`, or the switch of another component.
    if (isGone || !requester || requester.chainId === chainId || state.status === "pending")
      return false;

    unwatch?.();
    // Each switch has a state of its own, so a late answer cannot fail the one that came after it.
    const pending: NetworkSwitchState = { status: "pending", targetChainId: chainId };
    const fail = (cause: unknown): void => {
      if (state !== pending) return;
      const error = normalizeError(cause);
      setState({ status: "failed", targetChainId: chainId, error });
      onError(error);
    };
    setState(pending);
    // Some wallets would go there all the same, and leave the app on a chain that it cannot read.
    if (!config.chains.some(({ id }) => id === chainId)) {
      fail(new CropsKitError("E_UNSUPPORTED_CHAIN"));
      return false;
    }

    // The chain that the wallet is on decides, not its answer: some move and never answer.
    const follow = (): void => {
      const holder = holderOf(config);
      const isSame =
        holder?.address === requester.address && holder.connector.uid === requester.connector.uid;
      if (!isSame) cancel();
      else if (holder.chainId !== chainId) {
        if (state.status === "switched") cancel();
      } else if (state.status !== "switched") setState({ status: "switched", chainId });
    };

    unwatch = config.subscribe((now) => now, follow);
    timer = setTimeout(() => fail(new CropsKitError("E_CONNECT_TIMEOUT")), timeoutMs);
    // Before the wallet is asked, because it may move before it even returns.
    const hasSwitched = new Promise<boolean>((resolve) => void (resolveSwitch = resolve));
    requestChain(config, requester.connector, chainId).catch(fail);
    return hasSwitched;
  };

  return {
    read: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Returns what to do once the component is gone. Strict Mode does both, and then mounts again. */
    mount: () => {
      isGone = false;
      return () => {
        isGone = true;
        cancel();
      };
    },
    switchTo,
    cancel,
  };
}

/**
 * Asks the connected wallet to move to another chain, and tracks that Network Switch: a deadline, a
 * way to cancel, and why it failed. Each call to the hook tracks a switch of its own.
 *
 * A failed switch, for whatever reason the wallet gave, still becomes `switched` if the wallet
 * arrives after all. A switch is forgotten once the wallet leaves that chain, changes account,
 * disconnects or makes way for another wallet. A chain that is not in the config fails at once,
 * without asking the wallet, and stays `failed` until `cancel` or the next switch.
 */
export function useNetworkSwitch({
  timeoutMs = 5 * 60_000,
  onError,
}: NetworkSwitchOptions = {}): NetworkSwitch {
  const config = useConfig();
  const wallet = useWallet();
  const chains = useChains();
  const network = useMemo(() => createSwitch(config), [config]);
  const state = useSyncExternalStore(network.subscribe, network.read, () => IDLE);
  // `useEffectEvent` would do, but React 19.0 and 19.1 do not have it.
  const latestOnError = useRef(onError);
  // Both before the layout effects of the component itself, which may already call `switchTo`.
  useLayoutEffect(() => {
    latestOnError.current = onError;
  });
  useLayoutEffect(() => network.mount(), [network]);
  const switchTo = useCallback(
    (chainId: number) =>
      network.switchTo(chainId, timeoutMs, (error) => latestOnError.current?.(error)),
    [network, timeoutMs],
  );
  const current = wallet.status === "connected" ? wallet.chain : undefined;
  return { state, current, chains, switchTo, cancel: network.cancel };
}
