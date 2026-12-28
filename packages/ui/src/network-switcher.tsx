import type { CropsKitError } from "@cropskit/core";
import { type NetworkSwitch, useNetworkSwitch, useWallet } from "@cropskit/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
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

/**
 * Asks the wallet to change network. It sits next to your form and never replaces it, so what the
 * user typed stays.
 */
export function NetworkSwitcher({ chainId }: NetworkSwitcherProps): ReactNode {
  const wallet = useWallet();
  if (!("address" in wallet)) return null;
  if (chainId === undefined) return <NetworkList />;
  // Starts over for another wallet, account or network. A notice about the last one goes at once.
  const key = `${wallet.connector.uid} ${wallet.address.toLowerCase()} ${chainId}`;
  return <NetworkNotice key={key} chainId={chainId} />;
}

/** What the element around a Network Switch says about it, and how it keeps the focus. */
function useSwitcher({ state, current }: NetworkSwitch) {
  const failure = state.status === "failed" ? state.error : undefined;
  const isWaiting = state.status === "pending";
  const shown = state.status === "switched" ? "idle" : state.status;
  const position = current ? "supported" : "unsupported";

  const root = useRef<HTMLDivElement>(null);
  const lastShown = useRef(shown);
  useEffect(() => {
    if (lastShown.current === shown) return;
    lastShown.current = shown;
    // The button that had the focus is gone. Stay here, so that Tab goes on from this place.
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [shown]);
  return {
    ref: root,
    role: "group",
    "aria-label": "Network",
    tabIndex: -1,
    "data-cropskit": "",
    "data-slot": "network-switcher",
    "data-state": shown,
    "data-network-status": isWaiting ? "switching" : failure ? "failed" : position,
    "data-error-code": failure?.code,
  };
}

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

function NetworkNotice({ chainId }: { chainId: number }): ReactNode {
  const network = useNetworkSwitch();
  const { state, current, chains } = network;
  const attributes = useSwitcher(network);
  const needed = chains.find(({ id }) => id === chainId)?.name ?? `chain ${chainId}`;
  const isMet = current?.id === chainId;
  const stage = useFolding(isMet);
  const hasSwitched = state.status === "switched" && state.chainId === chainId;
  if (stage === "gone" && !hasSwitched) return null;
  return (
    <div
      {...attributes}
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

type MismatchProps = { network: NetworkSwitch; chainId: number; needed: string };

function Mismatch({ network, chainId, needed }: MismatchProps): ReactNode {
  const { state, current, switchTo, cancel } = network;
  const isWaiting = state.status === "pending";
  const isFailed = state.status === "failed";
  return (
    <>
      <div data-slot="notice-text">
        {isFailed ? (
          <Failure error={state.error} current={current} />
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
        <CancelSwitch cancel={cancel} />
      ) : (
        <button
          type="button"
          data-slot="switch"
          data-primary=""
          onClick={() => void switchTo(chainId)}
        >
          {isFailed ? "Try again" : `Switch to ${needed}`}
        </button>
      )}
    </>
  );
}

export function NetworkList({ onSwitched }: { onSwitched?: (() => void) | undefined }): ReactNode {
  const network = useNetworkSwitch();
  const { state, current, chains, switchTo, cancel } = network;
  const attributes = useSwitcher(network);
  const isWaiting = state.status === "pending";
  return (
    <div {...attributes}>
      {chains.map((chain) => {
        const isCurrent = chain.id === current?.id;
        const isAsked = isWaiting && chain.id === state.targetChainId;
        return (
          <button
            key={chain.id}
            type="button"
            data-slot="switch"
            aria-current={isCurrent ? "true" : undefined}
            aria-disabled={isWaiting}
            data-waiting={isAsked ? "" : undefined}
            onClick={async () => {
              if (await switchTo(chain.id)) onSwitched?.();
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
          <CancelSwitch cancel={cancel} />
        </div>
      )}
      {state.status === "failed" && <Failure error={state.error} current={current} />}
    </div>
  );
}

function CancelSwitch({ cancel }: Pick<NetworkSwitch, "cancel">): ReactNode {
  return (
    <button type="button" data-slot="cancel-switch" onClick={cancel}>
      Cancel
    </button>
  );
}

type FailureProps = { error: CropsKitError; current: NetworkSwitch["current"] };

function Failure({ error, current }: FailureProps): ReactNode {
  const isDeclined = error.code === "E_USER_REJECTED";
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
