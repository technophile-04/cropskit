"use client";

import type { WalletState } from "@cropskit/core";
import { useDisconnectWallet, useWallet } from "@cropskit/react";
import { Check, ChevronDown, Copy, ExternalLink, LogOut, QrCode as QrGlyph } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Blockie } from "@/components/cropskit-blockie";
import { NetworkSwitcher } from "@/components/cropskit-network";
import { QrCode } from "@/components/cropskit-qr";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";

type View = "account" | "receive" | "network";
type Connected = Extract<WalletState, { address: unknown }>;

const shorten = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const TITLES: Record<View, string> = {
  account: "Account",
  receive: "Receive",
  network: "Switch network",
};

type AccountProps = { buttonRef: RefObject<HTMLButtonElement | null>; onConnect: () => void };

/** The button in the page. It stays the same element, so the focus has somewhere to return to. */
export function Account({ buttonRef, onConnect }: AccountProps) {
  const wallet = useWallet();
  const [wantsOpen, setWantsOpen] = useState(false);
  const [view, setView] = useState<View>("account");
  const connected = "address" in wallet ? wallet : undefined;
  if (wantsOpen && !connected) setWantsOpen(false);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const goTo = (next: View) => {
    setView(next);
    requestAnimationFrame(() => titleRef.current?.focus());
  };
  const chain = wallet.status === "connected" ? wallet.chain.name : "Wrong network";
  return (
    <Popover
      open={wantsOpen && connected !== undefined}
      onOpenChange={(next: boolean) => {
        if (next && !connected) {
          onConnect();
          return;
        }
        setView("account");
        setWantsOpen(next);
      }}
    >
      <PopoverTrigger
        ref={buttonRef}
        className={buttonVariants({
          variant: connected ? "outline" : "default",
          size: "lg",
          className: "h-11 min-w-40",
        })}
        data-slot="connect-button"
        data-state={wallet.status}
        data-network-status={
          connected && (wallet.status === "connected" ? "supported" : "unsupported")
        }
      >
        {connected ? (
          <>
            <Avatar address={connected.address} className="size-6" />
            <span className="font-mono text-xs" data-slot="fingerprint">
              {shorten(connected.address)}
            </span>
            <span className="text-xs text-muted-foreground" data-slot="chain-badge">
              {chain}
            </span>
          </>
        ) : (
          "Connect wallet"
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1.5rem)]"
        aria-label={TITLES[view]}
        data-slot="account-popover"
        data-view={view}
      >
        <p ref={titleRef} tabIndex={-1} className="font-medium outline-none" data-slot="title">
          {TITLES[view]}
        </p>
        {connected && view === "account" && (
          <Overview wallet={connected} chain={chain} onView={goTo} />
        )}
        {connected && view === "receive" && <Receive address={connected.address} />}
        {view === "network" && <NetworkSwitcher onSwitched={() => goTo("account")} />}
        {view !== "account" && (
          <Button
            variant="ghost"
            size="lg"
            className="h-11"
            data-slot="back"
            onClick={() => goTo("account")}
          >
            Back
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

const ROW = "h-11 justify-start gap-3 px-2";

type OverviewProps = { wallet: Connected; chain: string; onView: (view: View) => void };

function Overview({ wallet, chain, onView }: OverviewProps) {
  const disconnect = useDisconnectWallet();
  const explorer =
    wallet.status === "connected" ? wallet.chain.blockExplorers?.default.url : undefined;
  return (
    <>
      <div className="flex flex-col items-center gap-1">
        <Avatar address={wallet.address} className="size-16" />
        <CopyAddress address={wallet.address} />
        <Button
          variant="outline"
          size="lg"
          className="h-11"
          aria-label={`${chain}. Switch network`}
          data-slot="network-button"
          onClick={() => onView("network")}
        >
          {chain}
          <ChevronDown />
        </Button>
      </div>
      <Separator />
      <div className="grid" data-slot="account-actions">
        <Button
          variant="ghost"
          size="lg"
          className={ROW}
          data-slot="receive"
          onClick={() => onView("receive")}
        >
          <QrGlyph />
          Receive address
        </Button>
        {explorer !== undefined && (
          <a
            className={buttonVariants({ variant: "ghost", size: "lg", className: ROW })}
            href={`${explorer}/address/${wallet.address}`}
            target="_blank"
            rel="noreferrer"
            data-slot="explorer"
          >
            <ExternalLink />
            View on explorer
          </a>
        )}
        {/* Room for your own actions. */}
        <Button
          variant="ghost"
          size="lg"
          className={`${ROW} text-destructive`}
          data-slot="disconnect"
          onClick={() => void disconnect()}
        >
          <LogOut />
          Disconnect
        </Button>
      </div>
    </>
  );
}

function Receive({ address }: { address: string }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="size-48 overflow-hidden rounded-lg border bg-white [&_svg]:size-full">
        <QrCode slot="receive-qr" label="QR code of your address" text={address} />
      </div>
      <p className="font-mono text-xs break-all select-all" data-slot="full-address">
        {address}
      </p>
      <CopyAddress address={address} />
    </div>
  );
}

function CopyAddress({ address }: { address: string }) {
  const [outcome, setOutcome] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!outcome) return undefined;
    const timer = setTimeout(() => setOutcome(undefined), 1_500);
    return () => clearTimeout(timer);
  }, [outcome]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setOutcome("copied");
    } catch {
      setOutcome("failed");
    }
  };
  return (
    <>
      <Button
        variant="ghost"
        size="lg"
        className="h-11 font-mono text-xs"
        aria-label={`Copy address ${shorten(address)}`}
        data-slot="copy-address"
        data-outcome={outcome}
        onClick={() => void copy()}
      >
        {shorten(address)}
        {outcome === "copied" ? <Check /> : <Copy />}
      </Button>
      <span role="status" className="sr-only">
        {outcome === "copied" && "Address copied"}
        {outcome === "failed" && "Your browser did not allow copying"}
      </span>
    </>
  );
}

function Avatar({ address, className }: { address: string; className: string }) {
  return (
    <span
      className={`${className} shrink-0 overflow-hidden rounded-full [&_svg]:size-full!`}
      data-slot="avatar"
    >
      <Blockie address={address} />
    </span>
  );
}
