"use client";

import { normalizeError } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { Check } from "lucide-react";
import { useChains, useSwitchChain } from "wagmi";
import { Button } from "@/components/ui/button";

type NetworkSwitcherProps = {
  /**
   * The network that this part of the page needs. It then shows a notice while the wallet is on
   * another one, and nothing otherwise. Without it, it lists every network of your `wagmi` config.
   */
  chainId?: number;
  onSwitched?: () => void;
};

/** Asks the wallet to change network. Put it next to a form, so that what the user typed stays. */
export function NetworkSwitcher({ chainId, onSwitched }: NetworkSwitcherProps) {
  const wallet = useWallet();
  const chains = useChains();
  const { mutate, reset, variables, error, status } = useSwitchChain();
  if (!("address" in wallet)) return null;

  const current = wallet.status === "connected" ? wallet.chain : undefined;
  if (chainId !== undefined && current?.id === chainId) return null;
  // The wallet has the last word: it may have moved without answering us.
  const isUnmet = variables?.chainId !== current?.id;
  const isWaiting = status === "pending" && isUnmet;
  const failure = error && isUnmet ? normalizeError(error) : undefined;
  const isDeclined = failure?.code === "E_USER_REJECTED";
  const position = current ? "supported" : "unsupported";
  const place = current?.name ?? "an unsupported network";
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
        <p className="font-medium" data-slot="status">
          You’re on {place}
        </p>
      )}
      {failure && (
        <div role="alert">
          <p className="font-medium" data-slot="status">
            {isDeclined ? "Switch declined" : "Couldn’t switch network"}
          </p>
          <p className="text-muted-foreground" data-slot="remediation">
            Still on {place}.
          </p>
        </div>
      )}
      {!isWaiting &&
        chains
          .filter(({ id }) => chainId === undefined || id === chainId)
          .map(({ id, name }) => (
            <Button
              key={id}
              variant={chainId === undefined ? "ghost" : "outline"}
              size="lg"
              className="h-11 justify-between"
              aria-current={id === current?.id ? "true" : undefined}
              data-slot="switch"
              onClick={() => {
                if (id !== current?.id)
                  mutate({ chainId: id }, { onSuccess: () => onSwitched?.() });
              }}
            >
              {chainId === undefined ? name : failure ? "Try again" : `Switch to ${name}`}
              {id === current?.id && <Check />}
            </Button>
          ))}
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
