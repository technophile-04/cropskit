import { Dialog } from "@base-ui/react/dialog";
import type { CropsKitErrorCode } from "@cropskit/core";
import { warmUp } from "@cropskit/core/pairing";
import {
  type ConnectDialog as ConnectDialogState,
  type ConnectView,
  linksFor,
  type MobileLink,
  type MobileWallet,
  useConnectDialog,
  useWallet,
  type WalletGroup,
  type WalletOption,
} from "@cropskit/react";
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { CopyButton } from "./copy-button.tsx";
import { Icon, WalletIcon } from "./icon.tsx";
import { QrCode } from "./qr-code.tsx";
import { InlinePanel, Notice, Panel, type PortalContainer } from "./surface.tsx";

export type ConnectModalProps = {
  /** The button that opens it. */
  children: ReactElement;
  /**
   * Wallet apps to open from a phone, such as entries of `@cropskit/walletconnect/catalog`. They need
   * a connector that pairs.
   */
  mobileWallets?: readonly MobileWallet[] | undefined;
  /** Where to mount the dialog. Defaults to `<body>`. */
  portalContainer?: PortalContainer;
};

/** A dialog for connecting a wallet, opened by a button of your own. */
export function ConnectModal({
  children,
  mobileWallets,
  portalContainer,
}: ConnectModalProps): ReactNode {
  const dialog = useConnectDialog({ mobileWallets });
  return <ConnectDialog dialog={dialog} trigger={children} portalContainer={portalContainer} />;
}

type ConnectDialogProps = {
  dialog: ConnectDialogState;
  portalContainer: PortalContainer | undefined;
} & (
  | { trigger: ReactElement; finalFocus?: never }
  | { trigger?: never; finalFocus: RefObject<HTMLElement | null> }
);

export function ConnectDialog(props: ConnectDialogProps): ReactNode {
  const { dialog, trigger, finalFocus, portalContainer } = props;
  const { view } = dialog;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [last, setLast] = useState<string>();
  return (
    <Dialog.Root open={dialog.isOpen} onOpenChange={dialog.setOpen}>
      {trigger && <Dialog.Trigger render={trigger} />}
      <Dialog.Portal container={portalContainer}>
        <Dialog.Backdrop data-cropskit="" data-slot="backdrop" />
        <Dialog.Popup
          data-cropskit=""
          data-slot="connect-modal"
          data-view={view.name}
          {...stateOf(view)}
          initialFocus={titleRef}
          finalFocus={finalFocus}
        >
          <Panel kit={Dialog} titleRef={titleRef} {...frameOf(dialog)}>
            <Body view={view} dialog={dialog} last={last} onLeave={setLast} />
          </Panel>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export type ConnectPanelProps = {
  /**
   * Wallet apps to open from a phone, such as entries of `@cropskit/walletconnect/catalog`. They need
   * a connector that pairs. With `dialog`, give them to `useConnectDialog` instead.
   */
  mobileWallets?: readonly MobileWallet[] | undefined;
  /** What `useConnectDialog` returned, for an app that wants to know or decide what is on show. */
  dialog?: ConnectDialogState | undefined;
  /** Adds a close button. It calls off whatever is under way, then calls this. */
  onClose?: (() => void) | undefined;
  className?: string | undefined;
};

/**
 * Connects a wallet right in the page, such as on a login page. The same views as the dialog, without
 * a backdrop and without holding on to the focus. Renders nothing while a wallet is connected.
 */
export function ConnectPanel(props: ConnectPanelProps): ReactNode {
  const { mobileWallets, onClose, className } = props;
  const { status } = useWallet();
  // Preparing the links asks a relay for a code. That can wait until someone wants them.
  const [wantsLinks, setWantsLinks] = useState(false);
  const own = useConnectDialog({ mobileWallets: wantsLinks ? mobileWallets : undefined });
  const dialog = props.dialog ?? own;
  const { view, isOpen } = dialog;
  const [last, setLast] = useState<string>();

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
  const isReady = isOpen || !["empty", "connected"].includes(view.name);
  return (
    <InlinePanel
      // A new one for what turns up by itself, which then leaves the focus where the page has it.
      key={String([isReady, view.name === "empty"])}
      attributes={{ "data-slot": "connect-panel", className, ...(isReady && stateOf(view)) }}
      {...(isReady ? frameOf(dialog) : { title: VIEWS.picker[1], view: "loading" })}
      onClose={
        onClose &&
        (() => {
          dialog.setOpen(false);
          onClose();
        })
      }
    >
      {isReady ? (
        <Body
          view={view}
          dialog={dialog}
          last={last}
          onLeave={setLast}
          onWantLinks={
            !props.dialog && !wantsLinks && mobileWallets && linksFor(mobileWallets, undefined)[0]
              ? () => setWantsLinks(true)
              : undefined
          }
        />
      ) : (
        <div data-slot="notice">
          <span data-slot="skeleton" />
        </div>
      )}
    </InlinePanel>
  );
}

/** What each view is called, and how far the user has got by then. */
const VIEWS: Record<
  ConnectView["name"],
  [state: "idle" | "pending" | "failed" | "connected", title: string]
> = {
  picker: ["idle", "Connect wallet"],
  empty: ["idle", "No wallet found"],
  pending: ["pending", "Waiting for approval…"],
  qr: ["pending", "Pair with your phone"],
  handoff: ["pending", "Continue in "],
  fallback: ["pending", "Didn’t open?"],
  expired: ["failed", "Pairing code expired"],
  error: ["failed", "Couldn’t connect"],
  connected: ["connected", "Connected"],
};

const stateOf = (view: ConnectView) => ({
  "data-state": VIEWS[view.name][0],
  "data-error-code": view.name === "error" ? view.error.code : undefined,
});

function frameOf({ view, back }: ConnectDialogState) {
  const { name } = view;
  const [state, title] = VIEWS[name];
  // A wallet's answer changes the screen that asked for it, and does not replace it.
  const screen = name === "connected" ? view.from.name : name;
  return {
    view: name,
    title:
      name === "handoff"
        ? title + view.link.wallet.name
        : (name === "error" && ADVICE[view.error.code]?.(view.connector.name)[0]) || title,
    screen: screen === "error" ? "pending" : screen,
    onBack: state === "pending" || state === "failed" ? back : undefined,
  };
}

/** Failures that the user can do something about, in their words. */
const ADVICE: Partial<
  Record<CropsKitErrorCode, (wallet: string) => [title: string, status: string]>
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

type BodyProps = {
  view: ConnectView;
  dialog: ConnectDialogState;
  /** The wallet to focus when the user comes back to the picker. */
  last: string | undefined;
  onLeave: (uid: string) => void;
  /** Prepares the links to wallet apps, which are not there before. */
  onWantLinks?: (() => void) | undefined;
};

function Body(props: BodyProps): ReactNode {
  const { dialog } = props;
  const isConnected = props.view.name === "connected";
  const view = props.view.name === "connected" ? props.view.from : props.view;
  const step = { dialog, isConnected };
  switch (view.name) {
    case "picker":
      return <Picker {...props} view={view} />;
    case "empty":
      return (
        <Notice icon={<Icon name="wallet" />}>
          <p data-slot="status">
            Install one in this browser, or open this page in your wallet’s browser.
          </p>
          <ExternalLink slot="get-wallet" href="https://ethereum.org/wallets/find-wallet/">
            Get a wallet
          </ExternalLink>
        </Notice>
      );
    case "pending":
    case "error":
      return <Attempt {...step} view={view} />;
    case "expired":
      return (
        <Notice icon={<Icon name="qr" />}>
          <p data-slot="status">Codes only last a few minutes. Get a new one to carry on.</p>
          <button type="button" data-slot="refresh" data-primary="" onClick={dialog.retry}>
            Get a new code
          </button>
        </Notice>
      );
    case "qr":
      return <Pairing {...step} view={view} />;
    default:
      return <Handoff {...step} view={view} />;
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

type PickerProps = BodyProps & { view: ConnectView & { name: "picker" } };

function Picker({ view, dialog, last, onLeave, onWantLinks }: PickerProps): ReactNode {
  const { groups, links, linksFailed } = view;
  const isMissing =
    links.length === 0 && !groups.some(({ group }) => group === "installed" || group === "other");
  return (
    <>
      {isMissing && <p data-slot="empty">No browser wallets found</p>}
      {groups.map((group) => (
        <Group key={group.group} group={group}>
          {group.group === "mobile" && links.length > 0 && (
            <MobileLinks
              links={links}
              hasFailed={linksFailed}
              onRetry={dialog.retry}
              onFollow={dialog.follow}
            />
          )}
          {group.group === "mobile" && onWantLinks && (
            <button type="button" data-slot="show-links" onClick={onWantLinks}>
              <WalletIcon name="">
                <Icon name="wallet" />
              </WalletIcon>
              Open a wallet app
            </button>
          )}
          {group.wallets.map((option) => (
            <Option
              key={option.connector.uid}
              option={option}
              group={group.group}
              isLast={option.connector.uid === last}
              onChoose={() => {
                onLeave(option.connector.uid);
                dialog.choose(option.connector);
              }}
            />
          ))}
        </Group>
      ))}
      <p data-slot="onboarding">
        New to Ethereum?{" "}
        <ExternalLink href="https://ethereum.org/wallets/">Learn about wallets</ExternalLink>
      </p>
    </>
  );
}

function Group({ group, children }: { group: WalletGroup; children: ReactNode }): ReactNode {
  const heading = HEADINGS[group.group] ?? group.group;
  return (
    <div data-slot="wallet-group" data-group={group.group} role="group" aria-label={heading}>
      <p data-slot="group-heading" aria-hidden="true">
        {heading}
      </p>
      <div data-slot="group-options">{children}</div>
    </div>
  );
}

type OptionProps = {
  option: WalletOption;
  group: string;
  isLast: boolean;
  onChoose: () => void;
};

function Option({ option, group, isLast, onChoose }: OptionProps): ReactNode {
  const { connector, isRecent } = option;
  const warm = (): void => warmUp(connector);
  const pairs = connector.type === "pairing";
  return (
    <button
      type="button"
      data-slot={pairs ? "pairing-option" : "wallet-option"}
      data-availability={group === "installed" ? "installed" : "available"}
      data-return={isLast ? "" : undefined}
      onPointerEnter={warm}
      onFocus={warm}
      onClick={onChoose}
    >
      <WalletIcon {...connector}>{pairs && <Icon name="qr" />}</WalletIcon>
      <span data-slot="wallet-name">{pairs ? "Scan QR code" : connector.name}</span>
      {pairs && <span data-slot="wallet-hint">{connector.name}</span>}
      {isRecent && <span data-slot="recent">Recent</span>}
    </button>
  );
}

type MobileLinksProps = {
  links: readonly MobileLink[];
  hasFailed: boolean;
  onRetry: () => void;
  onFollow: (walletId: string) => void;
};

function MobileLinks({ links, hasFailed, onRetry, onFollow }: MobileLinksProps): ReactNode {
  if (hasFailed)
    return (
      <div data-slot="links-failed">
        <p role="alert">Couldn’t prepare the links to your wallets.</p>
        <button type="button" data-slot="retry" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  return (
    <div data-slot="mobile-links" aria-busy={links.some(({ href }) => href === undefined)}>
      {links.map(({ wallet, href }) => (
        // Without an `href` it is not a link yet, and cannot be tapped too early.
        <a
          key={wallet.id}
          href={href}
          data-slot="mobile-link"
          data-availability={href === undefined ? "preparing" : "available"}
          onClick={() => {
            if (href !== undefined) onFollow(wallet.id);
          }}
        >
          <WalletIcon {...wallet} />
          <span data-slot="wallet-name">{wallet.name}</span>
        </a>
      ))}
    </div>
  );
}

type ExternalLinkProps = {
  /** Makes it the main thing to do on this screen. */
  slot?: string;
  href: string;
  children: ReactNode;
};

function ExternalLink({ slot, href, children }: ExternalLinkProps): ReactNode {
  return (
    <a data-slot={slot} data-primary={slot && ""} href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" />
    </a>
  );
}

type StepProps<Name> = {
  view: ConnectView & { name: Name };
  /** The wallet said yes, and this is the last that the user sees. */
  isConnected: boolean;
  dialog: ConnectDialogState;
};

/** One wallet, from asking it to its answer. It stays on screen, so that the ring can close. */
function Attempt({ view, isConnected, dialog }: StepProps<"pending" | "error">): ReactNode {
  const { name } = view.connector;
  const error = view.name === "error" ? view.error : undefined;
  const advice = error && ADVICE[error.code]?.(name)[1];
  const isDelayed = view.name === "pending" && view.delayed;
  const waiting = isDelayed
    ? "Still waiting? Unlock your wallet and check for a hidden prompt."
    : `Confirm the connection in ${name}.`;
  return (
    <Notice
      icon={<WalletIcon {...view.connector} />}
      progress={error ? "failed" : isConnected ? "connected" : "waiting"}
    >
      {error ? (
        <div key="failed" role="alert">
          <p data-slot="status">{advice ?? error.message}</p>
          {!advice && <p data-slot="remediation">{error.remediation}</p>}
        </div>
      ) : (
        <p key={isConnected ? "connected" : "waiting"} data-slot="status" role="status">
          {isConnected ? `${name} is connected.` : waiting}
        </p>
      )}
      {error && (
        <button type="button" data-slot="retry" data-primary="" onClick={dialog.retry}>
          Try again
        </button>
      )}
    </Notice>
  );
}

/** Has its final size from the start, so that nothing moves once the code arrives. */
function Pairing({ view, isConnected }: StepProps<"qr">): ReactNode {
  const { connector, uri, expiresAt } = view;
  return (
    <div data-slot="notice">
      <p data-visually-hidden="" role="status">
        {!uri && "Preparing pairing code"}
      </p>
      <QrCode slot="pairing-qr" label="Pairing QR code" text={uri} isRounded>
        {isConnected ? <Icon name="check" /> : connector.icon && <WalletIcon {...connector} />}
      </QrCode>
      <p data-slot="status">Scan this code with the wallet on your phone.</p>
      <p data-slot="expiry">{expiresAt !== undefined && <Countdown until={expiresAt} />}</p>
      <div data-slot="exits">
        <CopyButton slot="copy-uri" text={uri} announcement="Pairing link copied">
          Copy link
        </CopyButton>
      </div>
    </div>
  );
}

function Countdown({ until }: { until: number }): ReactNode {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((until - now) / 1_000));
  return (
    <span>
      Expires in{" "}
      <span role="timer">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
    </span>
  );
}

function Handoff(props: StepProps<"handoff" | "fallback">): ReactNode {
  const { view, isConnected, dialog } = props;
  const { wallet, href, installUrl } = view.link;
  const isStuck = view.name === "fallback";
  return (
    <Notice
      icon={<WalletIcon {...wallet} />}
      progress={isConnected ? "connected" : isStuck ? undefined : "waiting"}
    >
      <p data-slot="status">
        {isStuck
          ? `${wallet.name} may not be installed on this device.`
          : "Approve the connection there, then come back to this page."}
      </p>
      {isStuck && installUrl !== undefined && (
        <ExternalLink slot="install" href={installUrl}>
          Install {wallet.name}
        </ExternalLink>
      )}
      <a
        href={href}
        data-slot="mobile-link"
        data-availability={href === undefined ? "preparing" : "available"}
        onClick={() => dialog.follow(wallet.id)}
      >
        Open {wallet.name} again
      </a>
      {isStuck && (
        <div data-slot="exits">
          <CopyButton slot="copy-link" text={href} announcement="Link copied">
            Copy link
          </CopyButton>
          <button type="button" data-slot="show-qr" onClick={dialog.showCode}>
            Show QR code
          </button>
        </div>
      )}
    </Notice>
  );
}
