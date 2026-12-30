"use client";

import type { WalletState } from "@cropskit/core";
import { useDisconnectWallet, useWallet } from "@cropskit/react";
import { ChevronDown, ExternalLink, LogOut, QrCode as QrGlyph, TriangleAlert } from "lucide-react";
import { Fragment, type RefObject, useRef, useState } from "react";
import { formatUnits } from "viem";
import { useBalance, useEnsAddress, useEnsAvatar, useEnsName } from "wagmi";
import { Blockie } from "@/components/cropskit-blockie";
import { NetworkSwitcher } from "@/components/cropskit-network";
import {
  BackButton,
  ChainLogo,
  CopyButton,
  Frame,
  Panel,
  QR_EYES,
} from "@/components/cropskit-parts";
import { QrCode } from "@/components/cropskit-qr";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

type View = "account" | "receive" | "network";
type Connected = Extract<WalletState, { address: unknown }>;

const shorten = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const TITLES: Record<View, string> = {
  account: "Account",
  receive: "Receive",
  network: "Switch network",
};

export type AccountOptions = {
  /** A name you already looked up. It is shown as it is, so check that it belongs to the address. */
  ensName?: string;
  /** An image you already looked up. */
  ensAvatar?: string;
  /** Looks the name and avatar up through your `wagmi` transport for Ethereum. Off by default. */
  resolveEns?: boolean;
  /** Reads the balance through your `wagmi` transport while the account is open. Off by default. */
  showBalance?: boolean;
};

const MAINNET = 1;
type Identity = { name: string | undefined; avatar: string | undefined };

/** Who an address is. A name counts only if it points back at the address, as anyone can claim one. */
function useIdentity(address: `0x${string}` | undefined, options: AccountOptions): Identity {
  const { ensName, ensAvatar, resolveEns = false } = options;
  const isWanted = resolveEns && address !== undefined && ensName === undefined;
  const { data: claimed } = useEnsName({ address, chainId: MAINNET, query: { enabled: isWanted } });
  const { data: owner } = useEnsAddress({
    name: claimed ?? undefined,
    chainId: MAINNET,
    query: { enabled: isWanted && Boolean(claimed) },
  });
  const isProven = isWanted && owner?.toLowerCase() === address.toLowerCase();
  const name = ensName ?? (isProven ? (claimed ?? undefined) : undefined);
  const { data: avatar } = useEnsAvatar({
    name,
    chainId: MAINNET,
    query: { enabled: resolveEns && name !== undefined && ensAvatar === undefined },
  });
  return { name, avatar: ensAvatar ?? avatar ?? undefined };
}

type AccountProps = AccountOptions & {
  buttonRef: RefObject<HTMLButtonElement | null>;
  onConnect: () => void;
};

/** The button in the page. It stays the same element, so the focus has somewhere to return to. */
export function Account({ buttonRef, onConnect, ...options }: AccountProps) {
  const wallet = useWallet();
  const [wantsOpen, setWantsOpen] = useState(false);
  const [view, setView] = useState<View>("account");
  const connected = "address" in wallet ? wallet : undefined;
  const identity = useIdentity(connected?.address, options);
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
        data-address={connected?.address}
      >
        {connected ? (
          <>
            <Avatar
              address={connected.address}
              src={identity.avatar}
              className="size-6 rounded-[calc(var(--radius)*0.8)]"
            />
            {identity.name === undefined ? (
              <span className="font-mono text-xs" data-slot="fingerprint">
                {shorten(connected.address)}
              </span>
            ) : (
              <span className="max-w-40 truncate" data-slot="ens">
                {identity.name}
              </span>
            )}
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
        {view !== "account" && <BackButton onClick={() => goTo("account")} />}
        <p
          ref={titleRef}
          tabIndex={-1}
          className="px-8 text-center font-medium outline-none"
          data-slot="title"
        >
          {TITLES[view]}
        </p>
        <Frame>
          {connected && (
            <Views
              view={view}
              wallet={connected}
              identity={identity}
              showBalance={options.showBalance}
              onView={goTo}
            />
          )}
        </Frame>
      </PopoverContent>
    </Popover>
  );
}

type AccountPanelProps = AccountOptions & {
  /** Adds a close button. */
  onClose?: () => void;
  className?: string;
};

/** The connected account right in the page. Renders nothing while disconnected. */
export function AccountPanel(props: AccountPanelProps) {
  const wallet = useWallet();
  // Starts over for whoever connects next.
  return "address" in wallet ? <ConnectedPanel {...props} wallet={wallet} /> : null;
}

type ConnectedPanelProps = AccountPanelProps & { wallet: Connected };

function ConnectedPanel({ wallet, onClose, className, ...options }: ConnectedPanelProps) {
  const [view, setView] = useState<View>("account");
  const identity = useIdentity(wallet.address, options);
  return (
    <Panel
      slot="account-panel"
      title={TITLES[view]}
      view={view}
      onBack={view === "account" ? undefined : () => setView("account")}
      onClose={onClose}
      className={className}
    >
      <Views
        view={view}
        wallet={wallet}
        identity={identity}
        showBalance={options.showBalance}
        onView={setView}
      />
    </Panel>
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

/** The link gets its classes unmerged, so the padding has to win over that of the button's size. */
const ROW = "h-11 justify-start gap-3 px-2!";
/** On the edge of the portrait. The chip is smaller than what a finger can hit around it. */
const DOCKED =
  "absolute -right-4 -bottom-3.5 isolate h-11 min-w-11 gap-px py-0 pr-1.25 pl-0.5 hover:bg-transparent dark:hover:bg-transparent before:absolute before:-inset-x-px before:inset-y-2 before:-z-10 before:rounded-lg before:bg-muted before:shadow-[0_0_0_2.5px_var(--popover)] before:transition-colors hover:before:bg-accent";

/** The same in the popover and in the page. */
function Views({ view, ...props }: OverviewProps & { view: View }) {
  if (view === "receive")
    return <Receive address={props.wallet.address} avatar={props.identity.avatar} />;
  if (view === "network") return <NetworkSwitcher onSwitched={() => props.onView("account")} />;
  return <Overview {...props} />;
}

type OverviewProps = {
  wallet: Connected;
  identity: Identity;
  showBalance: boolean | undefined;
  onView: (view: View) => void;
};

function Overview({ wallet, identity, showBalance, onView }: OverviewProps) {
  const disconnect = useDisconnectWallet();
  const explorer =
    wallet.status === "connected" ? wallet.chain.blockExplorers?.default.url : undefined;
  return (
    <>
      <div className="flex flex-col items-center gap-1">
        <div className="relative mb-3.5" data-slot="portrait">
          <Avatar
            address={wallet.address}
            src={identity.avatar}
            className="size-16 rounded-[calc(var(--radius)*1.8)]"
          />
          <Button
            variant="ghost"
            className={DOCKED}
            aria-label={`${chainOf(wallet)}. Switch network`}
            data-slot="network-button"
            onClick={() => onView("network")}
          >
            <span
              className="grid size-5.5 place-items-center rounded-[calc(var(--radius)*0.7)] bg-popover *:size-4"
              data-slot="chain-badge"
            >
              <ChainIcon wallet={wallet} />
            </span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </Button>
        </div>
        {identity.name !== undefined && (
          <p className="max-w-full truncate font-medium" data-slot="ens">
            {identity.name}
          </p>
        )}
        <CopyButton
          slot="copy-address"
          text={wallet.address}
          announcement="Address copied"
          className="font-mono text-xs"
        >
          <span className="sr-only">Copy address </span>
          {shorten(wallet.address)}
        </CopyButton>
        {showBalance && wallet.status === "connected" && (
          <Balance address={wallet.address} chainId={wallet.chain.id} />
        )}
        {wallet.status === "unsupported-chain" && (
          <Button
            variant="ghost"
            size="lg"
            className="-my-2 h-11 gap-1 font-normal text-amber-700 dark:text-amber-400"
            data-slot="switch-network"
            onClick={() => onView("network")}
          >
            Unsupported network · <span className="font-medium underline">Switch</span>
          </Button>
        )}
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
            href={`${explorer.replace(/\/$/, "")}/address/${wallet.address}`}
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

function Balance({ address, chainId }: { address: `0x${string}`; chainId: number }) {
  const { data, isError } = useBalance({ address, chainId });
  const amount = data && Number(formatUnits(data.value, data.decimals));
  return (
    <p className="text-muted-foreground" data-slot="balance">
      {amount !== undefined &&
        `${amount.toLocaleString(undefined, { maximumSignificantDigits: 5 })} ${data?.symbol}`}
      {amount === undefined &&
        (isError ? (
          "Balance unavailable"
        ) : (
          <>
            <Skeleton
              className="inline-block h-2 w-14 rounded-lg align-middle"
              data-slot="skeleton"
            />
            <span className="sr-only">Loading balance</span>
          </>
        ))}
    </p>
  );
}

/** Where each group of four digits starts, not counting the `0x` that goes with the first. */
const GROUP_STARTS = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36];

function Receive({ address, avatar }: { address: string; avatar: string | undefined }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <div
        className={`size-48 rounded-[calc(var(--radius)*1.4)] border bg-white ${QR_EYES} [&_[data-slot=qr-badge]]:size-[12%] [&_[data-slot=qr-badge]>*]:size-full [&_[data-slot=qr-modules]]:w-full [&_[data-slot=receive-qr]]:grid [&_[data-slot=receive-qr]]:place-items-center [&_[data-slot=receive-qr]>*]:[grid-area:1/1]`}
      >
        <QrCode slot="receive-qr" label="QR code of your address" text={address}>
          <Avatar address={address} src={avatar} className="rounded-[calc(var(--radius)*0.8)]" />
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

type AvatarProps = { address: string; src: string | undefined; className: string };

function Avatar({ address, src, className }: AvatarProps) {
  const [broken, setBroken] = useState<string>();
  return (
    <span
      className={`${className} block shrink-0 overflow-hidden [&_svg]:size-full! [&>img]:size-full [&>img]:object-cover`}
      data-slot="avatar"
      aria-hidden="true"
    >
      {src && src !== broken ? (
        <img src={src} alt="" onError={() => setBroken(src)} />
      ) : (
        <Blockie address={address} />
      )}
    </span>
  );
}
