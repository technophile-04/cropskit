import { normalizeError, type WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { type ReactNode, useEffect, useRef } from "react";
import { useChains, useSwitchChain } from "wagmi";
import { ChainLogo } from "./chain-logo.tsx";
import { Icon } from "./icon.tsx";

export type NetworkSwitcherProps = {
  /**
   * The network that this part of the page needs. It then shows a notice while the wallet is on
   * another one, and nothing otherwise. Without it, it lists every network of your `wagmi` config.
   */
  chainId?: number | undefined;
};

type ConnectedWallet = Extract<WalletState, { address: unknown }>;

/**
 * Asks the wallet to change network. It sits next to your form and never replaces it, so what the
 * user typed stays.
 */
export function NetworkSwitcher({ chainId }: NetworkSwitcherProps): ReactNode {
  const wallet = useWallet();
  if (!("address" in wallet)) return null;
  return chainId === undefined ? (
    <NetworkList wallet={wallet} />
  ) : (
    <NetworkNotice wallet={wallet} chainId={chainId} />
  );
}

/** One request at a time to change network, and what became of it. */
function useNetwork(wallet: ConnectedWallet) {
  const { mutate, reset, variables, error, status } = useSwitchChain();
  const current = wallet.status === "connected" ? wallet.chain : undefined;
  const target = variables?.chainId;
  // The wallet has the last word: it may have moved without answering us.
  const isWaiting = status === "pending" && target !== current?.id;
  const failure = error && target !== current?.id ? normalizeError(error) : undefined;
  const position = current ? "supported" : "unsupported";
  const state = isWaiting ? "pending" : failure ? "failed" : "idle";
  const hasSwitched = status !== "idle" && target === current?.id;

  const root = useRef<HTMLDivElement>(null);
  const shownState = useRef(state);
  useEffect(() => {
    if (shownState.current === state) return;
    shownState.current = state;
    // The button that had the focus is gone. Stay here, so that Tab goes on from this place.
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [state]);
  return {
    current,
    /** The network the user is waiting for, or could not get. */
    target,
    isWaiting,
    failure,
    hasSwitched,
    switchTo: mutate,
    /** Stops waiting. If the user still approves in the wallet, we follow. */
    cancel: reset,
    attributes: {
      ref: root,
      tabIndex: -1,
      "data-cropskit": "",
      "data-slot": "network-switcher",
      "data-state": state,
      "data-network-status": isWaiting ? "switching" : failure ? "failed" : position,
      "data-error-code": failure?.code,
    },
  };
}
type Network = ReturnType<typeof useNetwork>;

function NetworkNotice({
  wallet,
  chainId,
}: {
  wallet: ConnectedWallet;
  chainId: number;
}): ReactNode {
  const network = useNetwork(wallet);
  const { current, isWaiting, failure, hasSwitched, attributes } = network;
  const needed = useChains().find(({ id }) => id === chainId)?.name ?? `chain ${chainId}`;

  if (current?.id === chainId)
    return hasSwitched ? (
      <div {...attributes} data-visually-hidden="">
        <p role="status">Connected to {needed}</p>
      </div>
    ) : null;
  return (
    <div {...attributes} data-notice="" role="group" aria-label="Network">
      <Icon name="alert" />
      <div data-slot="notice-text">
        {failure ? (
          <Failure network={network} />
        ) : (
          <>
            <p data-slot="status">You’re on {current?.name ?? "an unsupported network"}</p>
            <p role="status">
              {isWaiting ? "Confirm in your wallet…" : `This page needs ${needed}.`}
            </p>
          </>
        )}
      </div>
      {isWaiting ? (
        <CancelSwitch network={network} />
      ) : (
        <button type="button" data-slot="switch" onClick={() => network.switchTo({ chainId })}>
          {failure ? "Try again" : `Switch to ${needed}`}
        </button>
      )}
    </div>
  );
}

type ListProps = { wallet: ConnectedWallet; onSwitched?: (() => void) | undefined };

export function NetworkList({ wallet, onSwitched }: ListProps): ReactNode {
  const network = useNetwork(wallet);
  const { current, target, isWaiting, failure, attributes } = network;
  const chains = useChains();
  return (
    <div {...attributes} role="group" aria-label="Network">
      {chains.map((chain) => {
        const isCurrent = chain.id === current?.id;
        return (
          <button
            key={chain.id}
            type="button"
            data-slot="switch"
            aria-current={isCurrent ? "true" : undefined}
            onClick={() => {
              if (!isCurrent)
                network.switchTo({ chainId: chain.id }, { onSuccess: () => onSwitched?.() });
            }}
          >
            <ChainLogo chain={chain} />
            <span data-slot="chain-name">{chain.name}</span>
            {isCurrent && <Icon name="check" />}
            {isWaiting && chain.id === target && <span data-slot="progress" />}
          </button>
        );
      })}
      {isWaiting && (
        <div data-slot="exits">
          <p role="status">Confirm in your wallet…</p>
          <CancelSwitch network={network} />
        </div>
      )}
      {failure && <Failure network={network} />}
    </div>
  );
}

function CancelSwitch({ network }: { network: Network }): ReactNode {
  return (
    <button type="button" data-slot="cancel-switch" onClick={network.cancel}>
      Cancel
    </button>
  );
}

function Failure({ network: { failure, current } }: { network: Network }): ReactNode {
  if (!failure) return null;
  const isDeclined = failure.code === "E_USER_REJECTED";
  return (
    <div role="alert">
      <p data-slot="status">{isDeclined ? "Switch declined" : "Couldn’t switch network"}</p>
      <p data-slot="remediation">
        {current ? `Still on ${current.name}.` : "Still on an unsupported network."}{" "}
        {isDeclined ? "Nothing else changed." : "Try again, or switch in your wallet."}
      </p>
    </div>
  );
}
