import { CropsKitError, normalizeError, projectWalletState } from "@cropskit/core";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Chain } from "viem";
import { type Config, useChains, useConfig } from "wagmi";
import { switchChain } from "wagmi/actions";
import { useWallet } from "./use-wallet.ts";

export type NetworkSwitchOptions = {
  /** When to give up on the wallet. Defaults to 5 minutes, as long as a Connection Attempt gets. */
  timeoutMs?: number | undefined;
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
  const { address, connector } = wallet;
  const chainId = wallet.status === "connected" ? wallet.chain.id : wallet.chainId;
  return { address, uid: connector.uid, chainId };
}

/** The Network Switches of one caller, one at a time. */
function createSwitch(config: Config) {
  const listeners = new Set<() => void>();
  let state = IDLE;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Stops looking at the wallet, which only a switch that is not `idle` does. */
  let unwatch: (() => void) | undefined;
  /** Tells whoever asked for the last switch how it went. */
  let answer: ((hasSwitched: boolean) => void) | undefined;

  const move = (next: NetworkSwitchState): void => {
    state = next;
    if (next.status !== "pending") {
      clearTimeout(timer);
      answer?.(next.status === "switched");
    }
    if (next.status === "idle") unwatch?.();
    for (const listener of listeners) listener();
  };
  const cancel = (): void => move(IDLE);

  const switchTo = (chainId: number, timeoutMs: number): Promise<boolean> => {
    const asked = holderOf(config);
    // A wallet that gets a second request while it shows the first stacks its prompts.
    if (!asked || asked.chainId === chainId || state.status === "pending")
      return Promise.resolve(false);

    attempts += 1;
    const attempt = attempts;
    const fail = (error: unknown): void => {
      if (attempt === attempts && state.status === "pending")
        move({ status: "failed", targetChainId: chainId, error: normalizeError(error) });
    };
    // The chain that the wallet is on decides, not its answer: some move and never answer.
    const follow = (): void => {
      const holder = holderOf(config);
      if (holder?.address !== asked.address || holder.uid !== asked.uid) cancel();
      else if (holder.chainId !== chainId) {
        if (state.status === "switched") cancel();
      } else if (state.status !== "switched") move({ status: "switched", chainId });
    };

    unwatch?.();
    unwatch = config.subscribe((now) => now, follow);
    timer = setTimeout(() => fail(new CropsKitError("E_CONNECT_TIMEOUT")), timeoutMs);
    const hasSwitched = new Promise<boolean>((resolve) => void (answer = resolve));
    move({ status: "pending", targetChainId: chainId });
    switchChain(config, { chainId }).catch(fail);
    return hasSwitched;
  };

  return {
    read: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) cancel();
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
 * A wallet that moves after the deadline still makes it `switched`. The switch is forgotten once
 * the wallet leaves that chain, changes account, disconnects or makes way for another wallet.
 */
export function useNetworkSwitch({
  timeoutMs = 5 * 60_000,
}: NetworkSwitchOptions = {}): NetworkSwitch {
  const config = useConfig();
  const wallet = useWallet();
  const chains = useChains();
  const network = useMemo(() => createSwitch(config), [config]);
  const state = useSyncExternalStore(network.subscribe, network.read, () => IDLE);
  const switchTo = useCallback(
    (chainId: number) => network.switchTo(chainId, timeoutMs),
    [network, timeoutMs],
  );
  const current = wallet.status === "connected" ? wallet.chain : undefined;
  return { state, current, chains, switchTo, cancel: network.cancel };
}
