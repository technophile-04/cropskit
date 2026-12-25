import { Popover } from "@base-ui/react/popover";
import type { WalletState } from "@cropskit/core";
import { useDisconnectWallet, useWallet } from "@cropskit/react";
import {
  Fragment,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { formatUnits } from "viem";
import { useBalance } from "wagmi";
import { ChainBadge } from "./chain-logo.tsx";
import { CopyButton } from "./copy-button.tsx";
import { Icon, Skeleton } from "./icon.tsx";
import { Avatar, type Identity, type IdentityOptions, shorten, useIdentity } from "./identity.tsx";
import { NetworkList } from "./network-switcher.tsx";
import { QrCode } from "./qr-code.tsx";
import { InlinePanel, Panel, type PortalContainer } from "./surface.tsx";

export type AccountOptions = IdentityOptions & {
  /** Reads the balance through your `wagmi` transport while the account is open. Off by default. */
  showBalance?: boolean | undefined;
  /** Buttons and links of your own, below ours. A function gets `close`, which closes the account. */
  accountActions?: ReactNode | ((close: () => void) => ReactNode);
  /** Where to mount the popover. Defaults to `<body>`. */
  portalContainer?: PortalContainer | undefined;
};

export type AccountPopoverProps = AccountOptions & {
  /** The button that opens it. */
  children: ReactElement;
};

/** The connected account, opened by a button of your own. Renders nothing while disconnected. */
export function AccountPopover({ children, ...options }: AccountPopoverProps): ReactNode {
  const wallet = useWallet();
  const identity = useIdentity(wallet, options);
  if (!("address" in wallet)) return null;
  return (
    <AccountSurface trigger={children} wallet={wallet} identity={identity} options={options} />
  );
}

export type AccountPanelProps = Omit<AccountOptions, "portalContainer"> & {
  /** Adds a close button, and is what `accountActions` gets as `close`. */
  onClose?: (() => void) | undefined;
  className?: string | undefined;
};

/** The connected account right in the page, such as in its settings. Renders nothing while disconnected. */
export function AccountPanel(props: AccountPanelProps): ReactNode {
  const wallet = useWallet();
  // Starts over for whoever connects next.
  return "address" in wallet ? <ConnectedPanel {...props} wallet={wallet} /> : null;
}

type ConnectedPanelProps = AccountPanelProps & { wallet: ConnectedWallet };

function ConnectedPanel(props: ConnectedPanelProps): ReactNode {
  const { wallet, onClose, className, ...options } = props;
  const identity = useIdentity(wallet, options);
  const { place, goTo } = usePlace();
  return (
    <InlinePanel
      attributes={{ "data-slot": "account-panel", className }}
      {...frameOf({ place, goTo, account: { wallet, identity }, options, onClose })}
      onClose={onClose}
    />
  );
}

type ConnectedWallet = Extract<WalletState, { address: unknown }>;
type View = "account" | "receive" | "network";
type Stop =
  | { view: "account" | "network" }
  /** The browser may have refused to copy the address. */
  | { view: "receive"; isCopyRefused?: boolean };
/** What is on show, and the view that the user came back from. Its button takes the focus. */
type Place = Stop & { last?: View };
type GoTo = (stop: Stop) => void;
type Account = { wallet: ConnectedWallet; identity: Identity };

const HOME: Place = { view: "account" };

function usePlace() {
  const [place, setPlace] = useState(HOME);
  const goTo: GoTo = (stop) => setPlace({ ...stop, last: place.view });
  return { place, goTo, goHome: () => setPlace(HOME) };
}

type AccountSurfaceProps = {
  trigger: ReactElement;
  wallet: WalletState;
  identity: Identity;
  options: AccountOptions;
  /** The user pressed the trigger without having an account to show. */
  onConnect?: (() => void) | undefined;
};

/** Keeps its trigger in place, whatever the wallet does, so that the focus has somewhere to return. */
export function AccountSurface(props: AccountSurfaceProps): ReactNode {
  const { trigger, wallet, identity, options, onConnect } = props;
  const [wantsOpen, setWantsOpen] = useState(false);
  const { place, goTo, goHome } = usePlace();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isSheet = useIsNarrow();

  const isConnected = "address" in wallet;
  if (wantsOpen && !isConnected) setWantsOpen(false);
  const isOpen = wantsOpen && isConnected;

  /** Kept while the popover closes after a disconnect, when there is no account anymore. */
  const [shown, setShown] = useState<Account>();
  if (isOpen && (shown?.wallet !== wallet || shown.identity !== identity))
    setShown({ wallet, identity });
  const account = isOpen ? { wallet, identity } : shown;

  const onOpenChange = (next: boolean): void => {
    if (next && !isConnected) onConnect?.();
    else {
      setWantsOpen(next);
      if (next) goHome();
    }
  };
  return (
    <Popover.Root open={isOpen} onOpenChange={onOpenChange} modal={isSheet}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal container={options.portalContainer}>
        {isSheet && <Popover.Backdrop data-cropskit="" data-slot="backdrop" />}
        <Popover.Positioner
          data-cropskit=""
          data-slot="account-positioner"
          align="end"
          sideOffset={8}
          collisionPadding={12}
        >
          <Popover.Popup
            data-cropskit=""
            data-slot="account-popover"
            data-state={isOpen ? "open" : "closed"}
            data-view={place.view}
            initialFocus={titleRef}
          >
            <Panel
              kit={Popover}
              titleRef={titleRef}
              {...frameOf({ place, goTo, account, options, onClose: () => setWantsOpen(false) })}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const TITLES: Record<View, string> = {
  account: "Account",
  receive: "Receive",
  network: "Switch network",
};

/** Matches the media query that turns surfaces into sheets in `styles.css`. */
const NARROW = "(max-width: 479.98px)";
const watchWidth = (onChange: () => void): (() => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const useIsNarrow = (): boolean =>
  useSyncExternalStore(
    watchWidth,
    () => matchMedia(NARROW).matches,
    () => false,
  );

type FrameProps = {
  place: Place;
  goTo: GoTo;
  account: Account | undefined;
  options: AccountOptions;
  onClose: (() => void) | undefined;
};
type ViewsProps = FrameProps & { account: Account };

/** What a surface shows for the place that the user is at. */
function frameOf(props: FrameProps) {
  const { place, goTo, account } = props;
  const { view } = place;
  const goBack = view === "account" ? undefined : (): void => goTo({ view: "account" });
  return {
    title: TITLES[view],
    view,
    onBack: goBack,
    children:
      account &&
      (view === "network" ? (
        <NetworkList wallet={account.wallet} onSwitched={goBack} />
      ) : place.view === "receive" ? (
        <Receive
          address={account.wallet.address}
          avatar={account.identity.avatar}
          isSelected={place.isCopyRefused}
        />
      ) : (
        <Overview {...props} account={account} />
      )),
  };
}

function Overview(props: ViewsProps): ReactNode {
  const { place, goTo, account, options, onClose } = props;
  const { accountActions } = options;
  const { wallet, identity } = account;
  const { address } = wallet;
  const chain = wallet.status === "connected" ? wallet.chain : undefined;
  const disconnect = useDisconnectWallet();
  const explorer = chain?.blockExplorers?.default.url;
  const returnFrom = (view: View) => (place.last === view ? "" : undefined);
  return (
    <>
      <div data-slot="identity">
        <div data-slot="portrait">
          <Avatar address={address} src={identity.avatar} />
          <button
            type="button"
            data-slot="network-button"
            data-return={returnFrom("network")}
            aria-label={`${chain?.name ?? "Unsupported network"}. Switch network`}
            onClick={() => goTo({ view: "network" })}
          >
            <ChainBadge chain={chain} />
            <Icon name="down" />
          </button>
        </div>
        {identity.name !== undefined && <p data-slot="ens">{identity.name}</p>}
        <CopyButton
          slot="copy-address"
          text={address}
          announcement="Address copied"
          onRefused={() => goTo({ view: "receive", isCopyRefused: true })}
        >
          <span data-visually-hidden="">Copy address </span>
          <span data-slot="fingerprint">{shorten(address)}</span>
        </CopyButton>
        {options.showBalance && <Balance address={address} chainId={chain?.id} />}
        {!chain && (
          <button
            type="button"
            data-slot="switch-network"
            onClick={() => goTo({ view: "network" })}
          >
            Unsupported network · <span>Switch</span>
          </button>
        )}
      </div>
      <div data-slot="account-actions">
        <button
          type="button"
          data-slot="receive"
          data-return={returnFrom("receive")}
          onClick={() => goTo({ view: "receive" })}
        >
          <Icon name="qr" />
          Receive address
        </button>
        {explorer !== undefined && (
          <a
            data-slot="explorer"
            href={`${explorer.replace(/\/$/, "")}/address/${address}`}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="external" />
            View on explorer
          </a>
        )}
        {typeof accountActions === "function" ? accountActions(() => onClose?.()) : accountActions}
        <button type="button" data-slot="disconnect" onClick={() => void disconnect()}>
          <Icon name="leave" />
          Disconnect
        </button>
      </div>
    </>
  );
}

type BalanceProps = { address: `0x${string}`; chainId: number | undefined };

function Balance({ address, chainId }: BalanceProps): ReactNode {
  const { data, isError } = useBalance({
    address,
    chainId,
    query: { enabled: chainId !== undefined },
  });
  if (chainId === undefined) return null;
  const amount = data && Number(formatUnits(data.value, data.decimals));
  return (
    <p data-slot="balance">
      {amount !== undefined &&
        `${amount.toLocaleString(undefined, { maximumSignificantDigits: 5 })} ${data?.symbol}`}
      {amount === undefined &&
        (isError ? "Balance unavailable" : <Skeleton label="Loading balance" />)}
    </p>
  );
}

/** Four digits each, with the `0x` in the first. */
const GROUPS = /^0x.{4}|.{4}/g;

type ReceiveProps = {
  address: string;
  avatar: string | undefined;
  isSelected: boolean | undefined;
};

function Receive({ address, avatar, isSelected }: ReceiveProps): ReactNode {
  const textRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isSelected && textRef.current) getSelection()?.selectAllChildren(textRef.current);
  }, [isSelected]);
  return (
    <div data-slot="notice">
      <QrCode slot="receive-qr" label="QR code of your address" text={address}>
        <Avatar address={address} src={avatar} />
      </QrCode>
      <p ref={textRef} data-slot="full-address">
        {/* In groups that eyes can compare. Copying them by hand still gives the bare address. */}
        {[...address.matchAll(GROUPS)].map(({ 0: group, index }) => (
          <Fragment key={index}>
            <span>{group}</span>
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
