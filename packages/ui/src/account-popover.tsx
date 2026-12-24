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
import { Icon } from "./icon.tsx";
import { Avatar, type Identity, type IdentityOptions, shorten, useIdentity } from "./identity.tsx";
import { NetworkList } from "./network-switcher.tsx";
import { QrCode } from "./qr-code.tsx";
import { Panel, type PortalContainer } from "./surface.tsx";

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
  const identity = useIdentity("address" in wallet ? wallet.address : undefined, options);
  if (!("address" in wallet)) return null;
  return (
    <AccountSurface trigger={children} wallet={wallet} identity={identity} options={options} />
  );
}

type ConnectedWallet = Extract<WalletState, { address: unknown }>;
type View = "account" | "receive" | "network";
type Account = { wallet: ConnectedWallet; identity: Identity };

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
  const [{ view, last }, setPlace] = useState<{ view: View; last?: View }>({ view: "account" });
  const [isCopyRefused, setIsCopyRefused] = useState(false);
  const goTo = (next: View): void => {
    setIsCopyRefused(false);
    setPlace({ view: next, last: view });
  };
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
      if (next) setPlace({ view: "account" });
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
            data-view={view}
            initialFocus={titleRef}
          >
            <Panel
              kit={Popover}
              title={TITLES[view]}
              titleRef={titleRef}
              view={view}
              onBack={view === "account" ? undefined : () => goTo("account")}
            >
              {account && (
                <AccountViews
                  view={view}
                  last={last}
                  onView={goTo}
                  isCopyRefused={isCopyRefused}
                  onCopyRefused={() => {
                    goTo("receive");
                    setIsCopyRefused(true);
                  }}
                  account={account}
                  options={options}
                  onClose={() => setWantsOpen(false)}
                />
              )}
            </Panel>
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

type ViewsProps = {
  view: View;
  /** The view that the user came back from. Its button takes the focus. */
  last: View | undefined;
  onView: (view: View) => void;
  /** The browser refused to copy the address. */
  isCopyRefused: boolean;
  onCopyRefused: () => void;
  account: Account;
  options: AccountOptions;
  onClose: () => void;
};

function AccountViews(props: ViewsProps): ReactNode {
  const { view, onView, account, isCopyRefused } = props;
  if (view === "network")
    return <NetworkList wallet={account.wallet} onSwitched={() => onView("account")} />;
  if (view === "receive")
    return (
      <Receive
        address={account.wallet.address}
        avatar={account.identity.avatar}
        isSelected={isCopyRefused}
      />
    );
  return <Overview {...props} />;
}

function Overview(props: ViewsProps): ReactNode {
  const { last, onView, onCopyRefused, account, options, onClose } = props;
  const { accountActions } = options;
  const { wallet, identity } = account;
  const { address } = wallet;
  const chain = wallet.status === "connected" ? wallet.chain : undefined;
  const disconnect = useDisconnectWallet();
  const explorer = chain?.blockExplorers?.default.url;
  const returnFrom = (view: View) => (last === view ? "" : undefined);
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
            onClick={() => onView("network")}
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
          onRefused={onCopyRefused}
        >
          <span data-visually-hidden="">Copy address </span>
          <span data-slot="fingerprint">{shorten(address)}</span>
        </CopyButton>
        {options.showBalance && <Balance address={address} chainId={chain?.id} />}
        {!chain && (
          <button type="button" data-slot="switch-network" onClick={() => onView("network")}>
            Unsupported network · <span>Switch</span>
          </button>
        )}
      </div>
      <div data-slot="account-actions">
        <button
          type="button"
          data-slot="receive"
          data-return={returnFrom("receive")}
          onClick={() => onView("receive")}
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
            View on explorer
            <Icon name="external" />
          </a>
        )}
        {typeof accountActions === "function" ? accountActions(onClose) : accountActions}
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
        (isError ? (
          "Balance unavailable"
        ) : (
          <>
            <span data-slot="skeleton" />
            <span data-visually-hidden="">Loading balance</span>
          </>
        ))}
    </p>
  );
}

/** Four digits each, with the `0x` in the first. */
const GROUPS = /^0x.{4}|.{4}/g;

type ReceiveProps = { address: string; avatar: string | undefined; isSelected: boolean };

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
