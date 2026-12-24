"use client";

import type { WalletState } from "@cropskit/core";
import { useDisconnectWallet, useWallet } from "@cropskit/react";
import {
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  LogOut,
  QrCode as QrGlyph,
  TriangleAlert,
} from "lucide-react";
import { Fragment, type RefObject, useRef, useState } from "react";
import { Blockie } from "@/components/cropskit-blockie";
import { NetworkSwitcher } from "@/components/cropskit-network";
import { ChainLogo, CopyButton, Frame } from "@/components/cropskit-parts";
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
            <Avatar address={connected.address} className="size-6 rounded-full" />
            <span className="font-mono text-xs" data-slot="fingerprint">
              {shorten(connected.address)}
            </span>
            <span
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
              data-slot="chain-badge"
            >
              <ChainIcon wallet={connected} />
              {/* On a phone, the mark alone. */}
              <span className="max-[479.98px]:sr-only">{chainOf(connected)}</span>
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
        {view !== "account" && (
          <Button
            variant="ghost"
            size="icon-lg"
            className="absolute top-0.5 left-0.5 size-11"
            aria-label="Back"
            data-slot="back"
            onClick={() => goTo("account")}
          >
            <ChevronLeft />
          </Button>
        )}
        <p
          ref={titleRef}
          tabIndex={-1}
          className="px-8 text-center font-medium outline-none"
          data-slot="title"
        >
          {TITLES[view]}
        </p>
        <Frame>
          {connected && view === "account" && <Overview wallet={connected} onView={goTo} />}
          {connected && view === "receive" && <Receive address={connected.address} />}
          {view === "network" && <NetworkSwitcher onSwitched={() => goTo("account")} />}
        </Frame>
      </PopoverContent>
    </Popover>
  );
}

const chainOf = (wallet: Connected) =>
  wallet.status === "connected" ? wallet.chain.name : "Unsupported network";

function ChainIcon({ wallet }: { wallet: Connected }) {
  return wallet.status === "connected" ? (
    <ChainLogo chain={wallet.chain} />
  ) : (
    <TriangleAlert className="text-amber-700 dark:text-amber-400" />
  );
}

const ROW = "h-11 justify-start gap-3 px-2";

type OverviewProps = { wallet: Connected; onView: (view: View) => void };

function Overview({ wallet, onView }: OverviewProps) {
  const disconnect = useDisconnectWallet();
  const explorer =
    wallet.status === "connected" ? wallet.chain.blockExplorers?.default.url : undefined;
  return (
    <>
      <div className="flex flex-col items-center gap-1">
        <Avatar address={wallet.address} className="size-16 rounded-2xl" />
        <CopyButton
          slot="copy-address"
          text={wallet.address}
          announcement="Address copied"
          className="font-mono text-xs"
        >
          <span className="sr-only">Copy address </span>
          {shorten(wallet.address)}
        </CopyButton>
        <Button
          variant="ghost"
          size="lg"
          className="h-11"
          aria-label={`${chainOf(wallet)}. Switch network`}
          data-slot="network-button"
          onClick={() => onView("network")}
        >
          <ChainIcon wallet={wallet} />
          {chainOf(wallet)}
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
          className={`${ROW} hover:text-destructive focus-visible:text-destructive`}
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

/** Where each group of four digits starts, not counting the `0x` that goes with the first. */
const GROUP_STARTS = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36];

function Receive({ address }: { address: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <div className="size-48 rounded-xl border bg-white [&_[data-slot=qr-badge]]:size-[12%] [&_[data-slot=qr-badge]>*]:size-full [&_[data-slot=qr-modules]]:w-full [&_[data-slot=receive-qr]]:grid [&_[data-slot=receive-qr]]:place-items-center [&_[data-slot=receive-qr]>*]:[grid-area:1/1]">
        <QrCode slot="receive-qr" label="QR code of your address" text={address}>
          <Avatar address={address} className="rounded-full" />
        </QrCode>
      </div>
      <p className="max-w-56 font-mono text-xs select-all" data-slot="full-address">
        {/* In groups that eyes can compare. Copying them by hand still gives the bare address. */}
        {GROUP_STARTS.map((start) => (
          <Fragment key={start}>
            <span className="mx-1">{address.slice(start && start + 2, start + 6)}</span>
            <wbr />
          </Fragment>
        ))}
      </p>
      <CopyButton slot="copy-address" text={address} announcement="Address copied">
        Copy address
      </CopyButton>
    </div>
  );
}

function Avatar({ address, className }: { address: string; className: string }) {
  return (
    <span
      className={`${className} block shrink-0 overflow-hidden [&_svg]:size-full!`}
      data-slot="avatar"
    >
      <Blockie address={address} />
    </span>
  );
}
