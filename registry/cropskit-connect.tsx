"use client";

import type { CropsKitErrorCode } from "@cropskit/core";
import { warmUp } from "@cropskit/core/pairing";
import {
  type ConnectDialog as ConnectDialogState,
  type ConnectView,
  type MobileWallet,
  linksFor,
  useConnectDialog,
  useWallet,
} from "@cropskit/react";
import { QrCode as QrGlyph, Wallet } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Account, type AccountOptions } from "@/components/cropskit-account";
import {
  BackButton,
  CopyButton,
  Frame,
  NoticeIcon,
  Panel,
  QrOutline,
  WalletIcon,
} from "@/components/cropskit-parts";
import { QrCode } from "@/components/cropskit-qr";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

type ConnectButtonProps = AccountOptions & {
  /** Wallet apps to open from a phone, such as entries of `@cropskit/walletconnect/catalog`. */
  mobileWallets?: readonly MobileWallet[];
};

/** Connects a wallet, then shows the account. */
export function ConnectButton({ mobileWallets, ...options }: ConnectButtonProps) {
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
        <Account buttonRef={buttonRef} onConnect={() => dialog.setOpen(true)} {...options} />
      )}
      <ConnectDialog dialog={dialog} />
    </>
  );
}

const STATES: Record<ConnectView["name"], "idle" | "pending" | "failed" | "connected"> = {
  picker: "idle",
  empty: "idle",
  pending: "pending",
  qr: "pending",
  handoff: "pending",
  fallback: "pending",
  expired: "failed",
  error: "failed",
  connected: "connected",
};

/** Failures that the user can do something about. The others come with their own words. */
const ADVICE: Partial<
  Record<CropsKitErrorCode, (wallet: string) => [title: string, text: string]>
> = {
  E_USER_REJECTED: () => [
    "Connection declined",
    "You declined the request. Try again when you’re ready.",
  ],
  E_WALLET_LOCKED: (wallet) => ["Unlock your wallet", `Open ${wallet}, unlock it, then try again.`],
  E_CONNECT_TIMEOUT: (wallet) => [
    "Wallet didn’t respond",
    `Open ${wallet} and check for an existing request.`,
  ],
};

/** What the dialog is called, and the one sentence below that. */
function describe(view: ConnectView): [title: string, text: string] {
  switch (view.name) {
    case "empty":
      return [
        "No wallet found",
        "Install one in this browser, or open this page in your wallet’s browser.",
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
      return ["Pairing code expired", "Codes only last a few minutes. Get a new one to carry on."];
    case "error":
      return (
        ADVICE[view.error.code]?.(view.connector.name) ?? [
          "Couldn’t connect",
          `${view.error.message} ${view.error.remediation}`,
        ]
      );
    case "connected":
      return [
        "Connected",
        view.from.name === "pending"
          ? `${view.from.connector.name} is connected.`
          : describe(view.from)[1],
      ];
    default:
      return ["Connect wallet", "Choose the wallet to use on this site."];
  }
}

/** From the bottom of a phone, where thumbs are. Anywhere else it is your dialog as it is. */
const SHEET = [
  "max-[479.98px]:top-auto max-[479.98px]:bottom-0 max-[479.98px]:max-w-full max-[479.98px]:translate-y-0 max-[479.98px]:rounded-b-none max-[479.98px]:duration-280",
  "max-[479.98px]:data-open:slide-in-from-bottom max-[479.98px]:data-open:zoom-in-100",
  "max-[479.98px]:data-closed:slide-out-to-bottom max-[479.98px]:data-closed:zoom-out-100",
  "motion-reduce:data-open:slide-in-from-bottom-0 motion-reduce:data-closed:slide-out-to-bottom-0",
].join(" ");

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
  const hasBack = STATES[view.name] === "pending" || STATES[view.name] === "failed";
  return (
    <Dialog open={dialog.isOpen} onOpenChange={dialog.setOpen}>
      <DialogContent
        className={`max-h-[calc(100dvh-1.5rem)] overflow-y-auto ${SHEET}`}
        data-slot="connect-modal"
        data-state={STATES[view.name]}
        data-view={view.name}
        data-error-code={view.name === "error" ? view.error.code : undefined}
      >
        {hasBack && <BackButton onClick={dialog.back} />}
        <DialogHeader className="text-center">
          <DialogTitle ref={titleRef} tabIndex={-1} className="px-8 outline-none" data-slot="title">
            {title}
          </DialogTitle>
          <DialogDescription
            className="text-balance"
            data-slot="status"
            role={STATES[view.name] === "failed" ? "alert" : "status"}
          >
            {text}
          </DialogDescription>
        </DialogHeader>
        <Frame>
          <Body view={view} dialog={dialog} />
        </Frame>
      </DialogContent>
    </Dialog>
  );
}

type ConnectPanelProps = {
  /** Wallet apps to open from a phone. With `dialog`, give them to `useConnectDialog` instead. */
  mobileWallets?: readonly MobileWallet[];
  /** What `useConnectDialog` returned, for an app that wants to know or decide what is on show. */
  dialog?: ConnectDialogState;
  /** Adds a close button. It calls off whatever is under way, then calls this. */
  onClose?: () => void;
  className?: string;
};

/** Connects a wallet right in the page. Renders nothing while a wallet is connected. */
export function ConnectPanel(props: ConnectPanelProps) {
  const { mobileWallets, onClose, className } = props;
  const { status } = useWallet();
  // Preparing the links asks a relay for a code. That can wait until someone wants them.
  const [wantsLinks, setWantsLinks] = useState(false);
  const own = useConnectDialog({ mobileWallets: wantsLinks ? mobileWallets : undefined });
  const dialog = props.dialog ?? own;
  const { view, isOpen } = dialog;
  const latest = useRef(dialog);
  useEffect(() => {
    latest.current = dialog;
  });
  useEffect(() => {
    if (status === "disconnected" && (wantsLinks || !latest.current.isOpen))
      latest.current.setOpen(true);
  }, [status, wantsLinks]);

  // It is closed for a moment before it opens, and while a wallet that has its own UI is in front.
  if (!isOpen && status !== "disconnected" && status !== "loading") return null;
  const close =
    onClose &&
    (() => {
      dialog.setOpen(false);
      onClose();
    });
  if (!isOpen && (view.name === "empty" || view.name === "connected"))
    return (
      <Panel
        slot="connect-panel"
        title="Connect wallet"
        view="loading"
        onClose={close}
        className={className}
      >
        <Skeleton className="mx-auto h-2 w-24" data-slot="skeleton" />
      </Panel>
    );
  const [title, text] = describe(view);
  const state = STATES[view.name];
  return (
    <Panel
      // A new one for what turns up by itself, which then leaves the focus where the page has it.
      key={String(view.name === "empty")}
      slot="connect-panel"
      title={title}
      text={text}
      isFailure={state === "failed"}
      view={view.name}
      state={state}
      errorCode={view.name === "error" ? view.error.code : undefined}
      onBack={state === "pending" || state === "failed" ? dialog.back : undefined}
      onClose={close}
      className={className}
    >
      <Body
        view={view}
        dialog={dialog}
        onWantLinks={
          !props.dialog && !wantsLinks && mobileWallets && linksFor(mobileWallets, undefined)[0]
            ? () => setWantsLinks(true)
            : undefined
        }
      />
    </Panel>
  );
}

type BodyProps = {
  view: ConnectView;
  dialog: ConnectDialogState;
  /** Prepares the links to wallet apps, which are not there before. */
  onWantLinks?: (() => void) | undefined;
};

function Body({ view, dialog, onWantLinks }: BodyProps) {
  // The screen that waited for the wallet is also the one that says it worked.
  const isConnected = view.name === "connected";
  const shown = isConnected ? view.from : view;
  const waiting = isConnected ? "connected" : "waiting";
  const hasDeclined = shown.name === "error" && shown.error.code === "E_USER_REJECTED";
  switch (shown.name) {
    case "picker":
      return <Picker view={shown} dialog={dialog} onWantLinks={onWantLinks} />;
    case "pending":
    case "error":
      return (
        <>
          <NoticeIcon
            progress={hasDeclined ? "declined" : shown.name === "error" ? "failed" : waiting}
          >
            <WalletIcon {...shown.connector} />
          </NoticeIcon>
          {shown.name === "error" && (
            <Button size="lg" className="h-11" data-slot="retry" onClick={dialog.retry}>
              Try again
            </Button>
          )}
        </>
      );
    case "expired":
      return (
        <Button size="lg" className="h-11" data-slot="refresh" onClick={dialog.retry}>
          Get a new code
        </Button>
      );
    case "qr":
      return <Pairing view={shown} isConnected={isConnected} />;
    case "handoff":
    case "fallback":
      return <Handoff view={shown} progress={waiting} dialog={dialog} />;
    default:
      return (
        <Link
          slot="get-wallet"
          href="https://ethereum.org/wallets/find-wallet/"
          isExternal
          isPrimary
        >
          Get a wallet
        </Link>
      );
  }
}

type PairingProps = { view: ConnectView & { name: "qr" }; isConnected: boolean };

/** Has its final size from the start, so that nothing moves once the code arrives. */
function Pairing({ view: { connector, uri, expiresAt }, isConnected }: PairingProps) {
  return (
    <>
      <div
        className={`mx-auto grid aspect-square w-64 max-w-full overflow-hidden rounded-xl border bg-white transition-opacity *:[grid-area:1/1] [&>div]:relative [&>div]:grid [&>div]:place-items-center [&>div>*]:[grid-area:1/1] [&_[data-slot=qr-badge]]:size-[14%] [&_[data-slot=qr-badge]>*]:size-full [&_[data-slot=qr-modules]]:w-full [&_[data-slot=qr-modules]]:animate-in [&_[data-slot=qr-modules]]:fade-in-0 [&_[data-slot=qr-modules]]:duration-220 motion-reduce:[&_[data-slot=qr-modules]]:animate-none ${isConnected ? "opacity-20" : ""}`}
      >
        <QrOutline
          className={`size-full transition-opacity duration-160 ${uri === undefined ? "" : "opacity-0"}`}
        />
        <QrCode slot="pairing-qr" label="Pairing QR code" text={uri} isRounded>
          {connector.icon && <WalletIcon {...connector} />}
        </QrCode>
      </div>
      <p role="status" className="sr-only">
        {uri === undefined && "Preparing pairing code"}
      </p>
      {/* There from the start, so that nothing moves once we know how long the code lasts. */}
      <p className="h-4 text-center text-xs text-muted-foreground" data-slot="expiry">
        {expiresAt !== undefined && (
          <span className="animate-in fade-in-0 duration-220 motion-reduce:animate-none">
            Expires in <Countdown until={expiresAt} />
          </span>
        )}
      </p>
      <CopyButton slot="copy-uri" text={uri} announcement="Pairing link copied">
        Copy link
      </CopyButton>
    </>
  );
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((until - now) / 1_000));
  return (
    <span role="timer" className="tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

type HandoffProps = {
  view: ConnectView & { name: "handoff" | "fallback" };
  progress: "waiting" | "connected";
  dialog: ConnectDialogState;
};

function Handoff({ view, progress, dialog }: HandoffProps) {
  const { wallet, href, installUrl } = view.link;
  const isStuck = view.name === "fallback";
  return (
    <>
      <NoticeIcon progress={isStuck && progress === "waiting" ? undefined : progress}>
        <WalletIcon {...wallet} />
      </NoticeIcon>
      {isStuck && installUrl !== undefined && (
        <Link slot="install" href={installUrl} isExternal>
          Install {wallet.name}
        </Link>
      )}
      <Link slot="mobile-link" href={href} onClick={() => dialog.follow(wallet.id)}>
        Open {wallet.name} again
      </Link>
      {isStuck && (
        <div className="grid grid-cols-2 gap-2">
          <CopyButton slot="copy-link" text={href} announcement="Link copied">
            Copy link
          </CopyButton>
          <Button
            variant="ghost"
            size="lg"
            className="h-11"
            data-slot="show-qr"
            onClick={dialog.showCode}
          >
            Show QR code
          </Button>
        </div>
      )}
    </>
  );
}

const HEADINGS: Partial<Record<string, string>> = {
  installed: "Installed",
  other: "Wallets",
  mobile: "Mobile wallet",
  social: "Sign in with",
  hardware: "Hardware",
  dev: "Development",
};

type PickerProps = BodyProps & { view: ConnectView & { name: "picker" } };

function Picker({ view: { groups, links, linksFailed }, dialog, onWantLinks }: PickerProps) {
  // A phone is then the best way in.
  const isMissing =
    links.length === 0 && !groups.some(({ group }) => group === "installed" || group === "other");
  return (
    <>
      {isMissing && (
        <p className="text-center text-muted-foreground" data-slot="empty">
          No browser wallets found
        </p>
      )}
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
              variant="secondary"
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
                <WalletIcon {...wallet} />
                <span data-slot="wallet-name">{wallet.name}</span>
              </Link>
            ))}
          {group === "mobile" && onWantLinks && (
            <Button
              variant="secondary"
              size="lg"
              className="h-14 justify-start gap-3 px-3"
              data-slot="show-links"
              onClick={onWantLinks}
            >
              <Wallet className="size-8 p-1.5" />
              Open a wallet app
            </Button>
          )}
          {wallets.map(({ connector, isRecent }) => {
            const pairs = connector.type === "pairing";
            const warm = () => warmUp(connector);
            return (
              <Button
                key={connector.uid}
                variant={pairs && isMissing ? "default" : "secondary"}
                size="lg"
                className="h-14 justify-start gap-3 px-3"
                data-slot={pairs ? "pairing-option" : "wallet-option"}
                data-availability={group === "installed" ? "installed" : "available"}
                onPointerEnter={warm}
                onFocus={warm}
                onClick={() => dialog.choose(connector)}
              >
                {pairs && !connector.icon ? (
                  <QrGlyph className="size-8 p-1.5" />
                ) : (
                  <WalletIcon {...connector} />
                )}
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
      <Onboarding />
    </>
  );
}

function Onboarding() {
  return (
    <p className="text-center text-muted-foreground" data-slot="onboarding">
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

type LinkProps = {
  slot: string;
  href: string | undefined;
  isExternal?: boolean;
  isPrimary?: boolean;
  onClick?: () => void;
  children: ReactNode;
};

/** A real link, because phones only open an app from one of those. */
function Link({ slot, href, isExternal, isPrimary, onClick, children }: LinkProps) {
  const color = isPrimary
    ? "bg-primary text-primary-foreground hover:bg-primary/90"
    : "bg-secondary text-secondary-foreground hover:bg-secondary/80";
  return (
    <a
      href={href}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noreferrer" : undefined}
      className={`flex min-h-11 items-center justify-center gap-3 rounded-lg px-3 font-medium has-[>[data-slot=wallet-icon]]:min-h-14 has-[>[data-slot=wallet-icon]]:justify-start data-[availability=preparing]:opacity-50 ${color}`}
      data-slot={slot}
      data-availability={href === undefined ? "preparing" : "available"}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
