"use client";

import type { CropsKitErrorCode } from "@cropskit/core";
import {
  type ConnectDialog as ConnectDialogState,
  type ConnectView,
  type MobileWallet,
  useConnectDialog,
  useWallet,
} from "@cropskit/react";
import { WalletIcon as WalletGlyph } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Account } from "@/components/cropskit-account";
import { QrCode } from "@/components/cropskit-qr";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

type ConnectButtonProps = {
  /** Wallet apps to open from a phone, such as entries of `@cropskit/walletconnect/catalog`. */
  mobileWallets?: readonly MobileWallet[];
};

/** Connects a wallet, then shows the account. */
export function ConnectButton({ mobileWallets }: ConnectButtonProps) {
  const wallet = useWallet();
  const dialog = useConnectDialog({ mobileWallets });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    // The dialog has no trigger of its own to give the focus back to.
    if (wasOpen.current && !dialog.isOpen) buttonRef.current?.focus();
    wasOpen.current = dialog.isOpen;
  }, [dialog.isOpen]);
  return (
    <>
      {wallet.status === "loading" ? (
        <Button
          variant="outline"
          size="lg"
          className="h-11 min-w-40"
          disabled
          aria-label="Restoring wallet"
          data-slot="connect-button"
          data-state="loading"
        >
          <Skeleton className="h-2 w-24" data-slot="skeleton" />
        </Button>
      ) : (
        <Account buttonRef={buttonRef} onConnect={() => dialog.setOpen(true)} />
      )}
      <ConnectDialog dialog={dialog} />
    </>
  );
}

const STATES: Record<ConnectView["name"], "idle" | "pending" | "failed"> = {
  picker: "idle",
  empty: "idle",
  pending: "pending",
  qr: "pending",
  handoff: "pending",
  fallback: "pending",
  expired: "failed",
  error: "failed",
};

/** Failures that the user can do something about. The others come with their own words. */
const ADVICE: Partial<Record<CropsKitErrorCode, [title: string, text: string]>> = {
  E_USER_REJECTED: [
    "Connection declined",
    "You declined the request. Try again when you’re ready.",
  ],
  E_WALLET_LOCKED: ["Unlock your wallet", "Open your wallet, unlock it, then try again."],
  E_CONNECT_TIMEOUT: [
    "Wallet didn’t respond",
    "Open your wallet and check for an existing request.",
  ],
};

/** What the dialog is called, and the one sentence below that. */
function describe(view: ConnectView): [title: string, text: string] {
  switch (view.name) {
    case "empty":
      return [
        "No wallet found",
        "Install a wallet in this browser, or open this page in your wallet’s browser.",
      ];
    case "pending":
      return [
        "Waiting for approval…",
        view.delayed
          ? "Still waiting? Unlock your wallet and check for a hidden prompt."
          : `Confirm the connection in ${view.connector.name}.`,
      ];
    case "qr":
      return ["Pair with your phone", "Scan this code with the wallet on your phone."];
    case "handoff":
      return [
        `Continue in ${view.link.wallet.name}`,
        "Approve the connection there, then come back to this page.",
      ];
    case "fallback":
      return ["Didn’t open?", `${view.link.wallet.name} may not be installed on this device.`];
    case "expired":
      return ["Pairing code expired", "Get a new code to carry on."];
    case "error":
      return (
        ADVICE[view.error.code] ?? [
          "Couldn’t connect",
          `${view.error.message} ${view.error.remediation}`,
        ]
      );
    default:
      return ["Connect wallet", "Choose the wallet to use on this site."];
  }
}

function ConnectDialog({ dialog }: { dialog: ConnectDialogState }) {
  const { view } = dialog;
  const [title, text] = describe(view);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownView = useRef(view.name);
  useEffect(() => {
    // The button that led here is gone, so tell screen readers where they are.
    if (shownView.current !== view.name) titleRef.current?.focus();
    shownView.current = view.name;
  }, [view.name]);
  return (
    <Dialog open={dialog.isOpen} onOpenChange={dialog.setOpen}>
      <DialogContent
        className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto max-[479.98px]:top-auto max-[479.98px]:bottom-0 max-[479.98px]:max-w-full max-[479.98px]:translate-y-0 max-[479.98px]:rounded-b-none"
        data-slot="connect-modal"
        data-state={STATES[view.name]}
        data-view={view.name}
        data-error-code={view.name === "error" ? view.error.code : undefined}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none" data-slot="title">
            {title}
          </DialogTitle>
          <DialogDescription
            data-slot="status"
            role={STATES[view.name] === "failed" ? "alert" : "status"}
          >
            {text}
          </DialogDescription>
        </DialogHeader>
        <Body view={view} dialog={dialog} />
      </DialogContent>
    </Dialog>
  );
}

type BodyProps = { view: ConnectView; dialog: ConnectDialogState };

function Body({ view, dialog }: BodyProps) {
  switch (view.name) {
    case "picker":
      return <Picker view={view} dialog={dialog} />;
    case "empty":
      return <Onboarding />;
    case "pending":
      return <Exits dialog={dialog} />;
    case "error":
    case "expired":
      return (
        <>
          <Button size="lg" className="h-11" data-slot="retry" onClick={dialog.retry}>
            {view.name === "error" ? "Try again" : "Get a new code"}
          </Button>
          <Exits dialog={dialog} />
        </>
      );
    case "qr":
      return (
        <>
          <div className="mx-auto size-64 max-w-full overflow-hidden rounded-lg border bg-white [&_svg]:size-full">
            {view.uri === undefined ? (
              <Skeleton className="size-full rounded-none" data-slot="qr-placeholder" />
            ) : (
              <QrCode slot="pairing-qr" label="Pairing QR code" text={view.uri} />
            )}
          </div>
          <Exits dialog={dialog} />
        </>
      );
    default: {
      const { wallet, href, installUrl } = view.link;
      return (
        <>
          <Link slot="mobile-link" href={href} onClick={() => dialog.follow(wallet.id)}>
            Open {wallet.name} again
          </Link>
          {view.name === "fallback" && installUrl !== undefined && (
            <Link slot="install" href={installUrl} isExternal>
              Install {wallet.name}
            </Link>
          )}
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            data-slot="show-qr"
            onClick={dialog.showCode}
          >
            Show QR code
          </Button>
          <Exits dialog={dialog} />
        </>
      );
    }
  }
}

const HEADINGS: Partial<Record<string, string>> = {
  installed: "Installed",
  other: "Wallets",
  mobile: "Mobile wallet",
  social: "Sign in with",
  hardware: "Hardware",
  dev: "Development",
};

type PickerProps = { view: ConnectView & { name: "picker" }; dialog: ConnectDialogState };

function Picker({ view: { groups, links, linksFailed }, dialog }: PickerProps) {
  return (
    <>
      {groups.map(({ group, wallets }) => (
        <div
          key={group}
          role="group"
          aria-label={HEADINGS[group] ?? group}
          className="grid gap-2"
          data-slot="wallet-group"
          data-group={group}
        >
          <p className="text-xs font-medium text-muted-foreground" aria-hidden="true">
            {HEADINGS[group] ?? group}
          </p>
          {group === "mobile" && linksFailed && (
            <Button
              variant="outline"
              size="lg"
              className="h-11"
              data-slot="retry"
              onClick={dialog.retry}
            >
              Couldn’t prepare your wallets. Try again
            </Button>
          )}
          {group === "mobile" &&
            !linksFailed &&
            links.map(({ wallet, href }) => (
              // Without an `href` it is not a link yet, and cannot be tapped too early.
              <Link
                key={wallet.id}
                slot="mobile-link"
                href={href}
                onClick={() => {
                  if (href !== undefined) dialog.follow(wallet.id);
                }}
              >
                {wallet.name}
              </Link>
            ))}
          {wallets.map(({ connector, isRecent }) => {
            const pairs = connector.type === "pairing";
            return (
              <Button
                key={connector.uid}
                variant="outline"
                size="lg"
                className="h-14 justify-start gap-3 px-3"
                data-slot={pairs ? "pairing-option" : "wallet-option"}
                data-availability={group === "installed" ? "installed" : "available"}
                onClick={() => dialog.choose(connector)}
              >
                <WalletIcon icon={connector.icon} />
                <span data-slot="wallet-name">{pairs ? "Scan QR code" : connector.name}</span>
                {isRecent && (
                  <span
                    className="ml-auto text-xs font-normal text-muted-foreground"
                    data-slot="recent"
                  >
                    Recent
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      ))}
      <Separator />
      <Onboarding />
    </>
  );
}

/** Wallets pad their icons with spaces and line breaks. */
function WalletIcon({ icon }: { icon: string | undefined }) {
  const [isBroken, setIsBroken] = useState(false);
  if (icon === undefined || isBroken) return <WalletGlyph className="size-8 p-1.5" />;
  return (
    <img src={icon.trim()} alt="" className="size-8 rounded-md" onError={() => setIsBroken(true)} />
  );
}

function Onboarding() {
  return (
    <p className="text-muted-foreground" data-slot="onboarding">
      New to Ethereum?{" "}
      <a
        href="https://ethereum.org/wallets/"
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center text-foreground underline underline-offset-4"
      >
        Learn about wallets
      </a>
    </p>
  );
}

function Exits({ dialog }: { dialog: ConnectDialogState }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="lg"
        className="h-11 flex-1"
        data-slot="choose-wallet"
        onClick={dialog.back}
      >
        Choose another wallet
      </Button>
      <Button
        variant="outline"
        size="lg"
        className="h-11 flex-1"
        data-slot="cancel"
        onClick={() => dialog.setOpen(false)}
      >
        Cancel
      </Button>
    </div>
  );
}

type LinkProps = {
  slot: string;
  href: string | undefined;
  isExternal?: boolean;
  onClick?: () => void;
  children: ReactNode;
};

/** A real link, because phones only open an app from one of those. */
function Link({ slot, href, isExternal = false, onClick, children }: LinkProps) {
  return (
    <a
      href={href}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noreferrer" : undefined}
      className="flex min-h-11 items-center justify-center rounded-lg border px-3 font-medium hover:bg-muted data-[availability=preparing]:opacity-50"
      data-slot={slot}
      data-availability={href === undefined ? "preparing" : "available"}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
