import { Dialog } from "@base-ui/react/dialog";
import type { CropsKitErrorCode } from "@cropskit/core";
import { warmUp } from "@cropskit/core/pairing";
import {
  type ConnectDialog as ConnectDialogState,
  type ConnectView,
  type MobileLink,
  type MobileWallet,
  useConnectDialog,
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
import { Notice, Panel, type PortalContainer } from "./surface.tsx";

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
  const state = STATES[view.name];
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** The wallet to focus when the user comes back to the picker. */
  const [last, setLast] = useState<string>();
  return (
    <Dialog.Root open={dialog.isOpen} onOpenChange={dialog.setOpen}>
      {trigger && <Dialog.Trigger render={trigger} />}
      <Dialog.Portal container={portalContainer}>
        <Dialog.Backdrop data-cropskit="" data-slot="backdrop" />
        <Dialog.Popup
          data-cropskit=""
          data-slot="connect-modal"
          data-state={state}
          data-view={view.name}
          data-error-code={view.name === "error" ? view.error.code : undefined}
          initialFocus={titleRef}
          finalFocus={finalFocus}
        >
          <Panel
            kit={Dialog}
            title={titleOf(view)}
            titleRef={titleRef}
            view={view.name}
            screen={screenOf(view)}
            onBack={state === "pending" || state === "failed" ? dialog.back : undefined}
          >
            <Body view={view} dialog={dialog} last={last} onLeave={setLast} />
          </Panel>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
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

/** A wallet's answer changes the screen that asked for it, and does not replace it. */
function screenOf(view: ConnectView): string {
  const { name } = view.name === "connected" ? view.from : view;
  return name === "error" ? "pending" : name;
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

function titleOf(view: ConnectView): string {
  switch (view.name) {
    case "pending":
      return "Waiting for approval…";
    case "qr":
      return "Pair with your phone";
    case "handoff":
      return `Continue in ${view.link.wallet.name}`;
    case "fallback":
      return "Didn’t open?";
    case "expired":
      return "Pairing code expired";
    case "empty":
      return "No wallet found";
    case "error":
      return ADVICE[view.error.code]?.(view.connector.name)[0] ?? "Couldn’t connect";
    case "connected":
      return "Connected";
    default:
      return "Connect wallet";
  }
}

type BodyProps = {
  view: ConnectView;
  dialog: ConnectDialogState;
  last: string | undefined;
  onLeave: (uid: string) => void;
};

function Body({ view, dialog, last, onLeave }: BodyProps): ReactNode {
  switch (view.name) {
    case "picker":
      return <Picker view={view} dialog={dialog} last={last} onLeave={onLeave} />;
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
      return <Attempt view={view} onRetry={dialog.retry} />;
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
      return <Pairing view={view} />;
    case "connected": {
      const { from } = view;
      if (from.name === "pending")
        return <Attempt view={from} isConnected onRetry={dialog.retry} />;
      if (from.name === "qr") return <Pairing view={from} isConnected />;
      return <Handoff view={from} isConnected dialog={dialog} />;
    }
    default:
      return <Handoff view={view} dialog={dialog} />;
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

function Picker({ view, dialog, last, onLeave }: PickerProps): ReactNode {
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
      <Onboarding />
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

function Onboarding(): ReactNode {
  return (
    <p data-slot="onboarding">
      New to Ethereum?{" "}
      <ExternalLink href="https://ethereum.org/wallets/">Learn about wallets</ExternalLink>
    </p>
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

type AttemptProps = {
  view: ConnectView & { name: "pending" | "error" };
  isConnected?: boolean;
  onRetry: () => void;
};

/** One wallet, from asking it to its answer. It stays on screen, so that the ring can close. */
function Attempt({ view, isConnected = false, onRetry }: AttemptProps): ReactNode {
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
        <button type="button" data-slot="retry" data-primary="" onClick={onRetry}>
          Try again
        </button>
      )}
    </Notice>
  );
}

type PairingProps = { view: ConnectView & { name: "qr" }; isConnected?: boolean };

/** Has its final size from the start, so that nothing moves once the code arrives. */
function Pairing({ view, isConnected = false }: PairingProps): ReactNode {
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

type HandoffProps = {
  view: ConnectView & { name: "handoff" | "fallback" };
  isConnected?: boolean;
  dialog: ConnectDialogState;
};

function Handoff({ view, isConnected = false, dialog }: HandoffProps): ReactNode {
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
        data-slot="mobile-link"
        data-availability={href === undefined ? "preparing" : "available"}
        href={href}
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
