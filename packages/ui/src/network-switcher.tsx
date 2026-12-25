import { CropsKitError, normalizeError, type WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useChains, useSwitchChain } from "wagmi";
import { ChainLogo } from "./chain-logo.tsx";
import { Icon, Progress } from "./icon.tsx";
import { useElapsed } from "./use-elapsed.ts";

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
  // Starts over for another account, which has nothing to do with what the last one said.
  const { address } = wallet;
  return chainId === undefined ? (
    <NetworkList key={address} wallet={wallet} />
  ) : (
    <NetworkNotice key={address} wallet={wallet} chainId={chainId} />
  );
}

/** When to stop waiting for the wallet. As long as a Connection Attempt gets. */
const SWITCH_MS = 5 * 60_000;

/** One request at a time to change network, and what became of it. */
function useNetwork(wallet: ConnectedWallet) {
  const { mutate, reset, variables, error, status, submittedAt } = useSwitchChain();
  const isOverdue = useElapsed(status === "pending" && submittedAt, SWITCH_MS);
  const current = wallet.status === "connected" ? wallet.chain : undefined;
  const target = variables?.chainId;
  // The wallet has the last word: it may have moved without answering us.
  const isUnmet = target !== current?.id;
  const reason = isOverdue
    ? new CropsKitError("E_CONNECT_TIMEOUT")
    : error && normalizeError(error);
  const failure = isUnmet ? reason : undefined;
  const isWaiting = isUnmet && status === "pending" && !failure;
  const position = current ? "supported" : "unsupported";
  const state = isWaiting ? "pending" : failure ? "failed" : "idle";
  const hasSwitched = status !== "idle" && !isUnmet;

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
      role: "group",
      "aria-label": "Network",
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

/** As long as the notice takes to fold away in `styles.css`. */
const FOLD_MS = 200;

/** Keeps the notice around while it folds away. */
function useFolding(isMet: boolean): "open" | "folding" | "gone" {
  const [wasMet, setWasMet] = useState(isMet);
  /** A new object each time that it starts to fold. */
  const [fold, setFold] = useState<object>();
  if (isMet !== wasMet) {
    setWasMet(isMet);
    setFold(isMet ? {} : undefined);
  }
  const isFolded = useElapsed(fold, FOLD_MS);
  if (!isMet) return "open";
  return fold && !isFolded ? "folding" : "gone";
}

type NoticeProps = { wallet: ConnectedWallet; chainId: number };

function NetworkNotice({ wallet, chainId }: NoticeProps): ReactNode {
  const network = useNetwork(wallet);
  const needed = useChains().find(({ id }) => id === chainId)?.name ?? `chain ${chainId}`;
  const isMet = network.current?.id === chainId;
  const stage = useFolding(isMet);
  if (stage === "gone" && !network.hasSwitched) return null;
  return (
    <div
      {...network.attributes}
      data-notice={stage}
      data-visually-hidden={stage === "gone" ? "" : undefined}
    >
      <div data-slot="notice-fold">
        <div data-slot="notice-body">
          <Icon name={isMet ? "check" : "alert"} />
          {isMet ? (
            <p role="status">Connected to {needed}</p>
          ) : (
            <Mismatch network={network} chainId={chainId} needed={needed} />
          )}
        </div>
      </div>
    </div>
  );
}

type MismatchProps = { network: Network; chainId: number; needed: string };

function Mismatch({ network, chainId, needed }: MismatchProps): ReactNode {
  const { current, isWaiting, failure } = network;
  return (
    <>
      <div data-slot="notice-text">
        {failure ? (
          <Failure failure={failure} current={current} />
        ) : (
          <>
            <p data-slot="status">
              {current ? `You’re on ${current.name}` : "Unsupported network"}
            </p>
            <p role="status">
              {isWaiting ? "Confirm in your wallet…" : `This page needs ${needed}.`}
            </p>
          </>
        )}
      </div>
      {isWaiting ? (
        <CancelSwitch network={network} />
      ) : (
        <button
          type="button"
          data-slot="switch"
          data-primary=""
          onClick={() => network.switchTo({ chainId })}
        >
          {failure ? "Try again" : `Switch to ${needed}`}
        </button>
      )}
    </>
  );
}

type ListProps = { wallet: ConnectedWallet; onSwitched?: (() => void) | undefined };

export function NetworkList({ wallet, onSwitched }: ListProps): ReactNode {
  const network = useNetwork(wallet);
  const { current, target, isWaiting, failure, attributes } = network;
  const chains = useChains();
  return (
    <div {...attributes}>
      {chains.map((chain) => {
        const isCurrent = chain.id === current?.id;
        const isAsked = isWaiting && chain.id === target;
        return (
          <button
            key={chain.id}
            type="button"
            data-slot="switch"
            aria-current={isCurrent ? "true" : undefined}
            aria-disabled={isWaiting}
            data-waiting={isAsked ? "" : undefined}
            onClick={() => {
              // A wallet that gets a second request while it shows the first stacks its prompts.
              if (!isCurrent && !isWaiting)
                network.switchTo({ chainId: chain.id }, { onSuccess: () => onSwitched?.() });
            }}
          >
            <ChainLogo chain={chain} />
            <span data-slot="chain-name">{chain.name}</span>
            {isCurrent && <Icon name="check" />}
            {isAsked && <Progress />}
          </button>
        );
      })}
      {isWaiting && (
        <div data-slot="exits">
          <p role="status">Confirm in your wallet…</p>
          <CancelSwitch network={network} />
        </div>
      )}
      {failure && <Failure failure={failure} current={current} />}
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

type FailureProps = { failure: CropsKitError; current: Network["current"] };

function Failure({ failure, current }: FailureProps): ReactNode {
  const isDeclined = failure.code === "E_USER_REJECTED";
  return (
    <div role="alert">
      <p data-slot="status">{isDeclined ? "Switch declined" : "Couldn’t switch network"}</p>
      <p data-slot="remediation">
        Still on {current?.name ?? "an unsupported network"}.{" "}
        {isDeclined ? "Nothing else changed." : "Try again, or switch in your wallet."}
      </p>
    </div>
  );
}
