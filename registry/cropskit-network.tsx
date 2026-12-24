"use client";

import { CropsKitError, normalizeError, type WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useChains, useSwitchChain } from "wagmi";
import { ChainLogo } from "@/components/cropskit-parts";
import { Button } from "@/components/ui/button";

type NetworkSwitcherProps = {
  /**
   * The network that this part of the page needs. It then shows a notice while the wallet is on
   * another one, and nothing otherwise. Without it, it lists every network of your `wagmi` config.
   */
  chainId?: number;
  onSwitched?: () => void;
};

/** When to stop waiting for the wallet. */
const SWITCH_MS = 5 * 60_000;

/** Asks the wallet to change network. Put it next to a form, so that what the user typed stays. */
export function NetworkSwitcher(props: NetworkSwitcherProps) {
  const wallet = useWallet();
  if (!("address" in wallet)) return null;
  // Starts over for another account or wallet, which has nothing to do with what the last one said.
  return <Switcher key={`${wallet.connector.uid} ${wallet.address}`} wallet={wallet} {...props} />;
}

type SwitcherProps = NetworkSwitcherProps & {
  wallet: Extract<WalletState, { address: unknown }>;
};

function Switcher({ wallet, chainId, onSwitched }: SwitcherProps) {
  const chains = useChains();
  const { mutate, reset, variables, error, status, submittedAt } = useSwitchChain();
  const [isOverdue, setIsOverdue] = useState(false);
  useEffect(() => {
    if (status !== "pending") return undefined;
    const timer = setTimeout(() => setIsOverdue(true), SWITCH_MS);
    return () => {
      clearTimeout(timer);
      setIsOverdue(false);
    };
  }, [status, submittedAt]);

  const current = wallet.status === "connected" ? wallet.chain : undefined;
  if (chainId !== undefined && current?.id === chainId) return null;
  // The wallet has the last word: it may have moved without answering us.
  const isUnmet = variables?.chainId !== current?.id;
  const reason = isOverdue ? new CropsKitError("E_CONNECT_TIMEOUT") : error;
  const failure = isUnmet && reason ? normalizeError(reason) : undefined;
  const isWaiting = isUnmet && status === "pending" && !failure;
  const isDeclined = failure?.code === "E_USER_REJECTED";
  const position = current ? "supported" : "unsupported";
  const needed = chains.find(({ id }) => id === chainId)?.name ?? `chain ${chainId}`;
  return (
    <div
      role="group"
      aria-label="Network"
      className={chainId === undefined ? "grid gap-1" : "grid gap-2 rounded-lg border p-3 text-sm"}
      data-slot="network-switcher"
      data-state={isWaiting ? "pending" : failure ? "failed" : "idle"}
      data-network-status={isWaiting ? "switching" : failure ? "failed" : position}
      data-error-code={failure?.code}
    >
      {chainId !== undefined && !failure && (
        <div>
          <p className="font-medium" data-slot="status">
            {current ? `You’re on ${current.name}` : "Unsupported network"}
          </p>
          {!isWaiting && <p className="text-muted-foreground">This page needs {needed}.</p>}
        </div>
      )}
      {failure && (
        <div role="alert">
          <p className="font-medium" data-slot="status">
            {isDeclined ? "Switch declined" : "Couldn’t switch network"}
          </p>
          <p className="text-muted-foreground" data-slot="remediation">
            {current ? `Still on ${current.name}.` : "Still on an unsupported network."}{" "}
            {isDeclined ? "Nothing else changed." : "Try again, or switch in your wallet."}
          </p>
        </div>
      )}
      {chainId === undefined
        ? chains.map((chain) => (
            <Button
              key={chain.id}
              variant="ghost"
              size="lg"
              className="h-11 justify-start gap-3 px-2 aria-disabled:not-data-waiting:opacity-45"
              aria-current={chain.id === current?.id ? "true" : undefined}
              aria-disabled={isWaiting}
              data-slot="switch"
              data-waiting={isWaiting && chain.id === variables?.chainId ? "" : undefined}
              onClick={() => {
                // A wallet that gets a second request while it shows the first stacks its prompts.
                if (chain.id !== current?.id && !isWaiting)
                  mutate({ chainId: chain.id }, { onSuccess: () => onSwitched?.() });
              }}
            >
              <ChainLogo chain={chain} />
              <span className="flex-1 text-start" data-slot="chain-name">
                {chain.name}
              </span>
              {chain.id === current?.id && <Check />}
              {isWaiting && chain.id === variables?.chainId && (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  data-slot="progress"
                />
              )}
            </Button>
          ))
        : !isWaiting && (
            <Button
              size="lg"
              className="h-11"
              data-slot="switch"
              onClick={() => mutate({ chainId })}
            >
              {failure ? "Try again" : `Switch to ${needed}`}
            </Button>
          )}
      {isWaiting && (
        <>
          <p role="status">Confirm in your wallet…</p>
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            data-slot="cancel-switch"
            onClick={() => reset()}
          >
            Cancel
          </Button>
        </>
      )}
    </div>
  );
}
