import { Dialog } from "@base-ui/react/dialog";
import type { CropsKitErrorCode } from "@cropskit/core";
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
import { Panel, type PortalContainer } from "./surface.tsx";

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
          data-state={STATES[view.name]}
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
            onBack={HAS_BACK.has(view.name) ? dialog.back : undefined}
          >
            <Body view={view} dialog={dialog} last={last} onLeave={setLast} />
          </Panel>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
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

/** The others have "Choose another wallet", which does the same. */
const HAS_BACK = new Set<ConnectView["name"]>(["qr", "handoff", "fallback", "expired"]);

/** Failures that the user can do something about, in their words. */
const ADVICE: Partial<
  Record<CropsKitErrorCode, { title: string; status: (wallet: string) => string }>
> = {
  E_USER_REJECTED: {
    title: "Connection declined",
    status: () => "You declined the request. Try again when you’re ready.",
  },
  E_WALLET_LOCKED: {
    title: "Unlock your wallet",
    status: (wallet) => `Open ${wallet}, unlock it, then try again.`,
  },
  E_CONNECT_TIMEOUT: {
    title: "Wallet didn’t respond",
    status: (wallet) => `Open ${wallet} and check for an existing request.`,
  },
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
    case "error":
      return ADVICE[view.error.code]?.title ?? "Couldn’t connect";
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
        <>
          <div data-slot="empty">
            <Icon name="wallet" />
            <p data-slot="status">No wallet found</p>
            <p>Install a wallet in this browser, or open this page in your wallet’s browser.</p>
          </div>
          <Onboarding />
        </>
      );
    case "pending":
      return (
        <Notice icon={<WalletIcon {...view.connector} />} isBusy>
          <p data-slot="status" role="status">
            {view.delayed
              ? "Still waiting? Unlock your wallet and check for a hidden prompt."
              : `Confirm the connection in ${view.connector.name}.`}
          </p>
          <Exits dialog={dialog} />
        </Notice>
      );
    case "error": {
      const { connector, error } = view;
      const advice = ADVICE[error.code];
      return (
        <Notice icon={<WalletIcon {...connector} />}>
          <div role="alert">
            <p data-slot="status">{advice?.status(connector.name) ?? error.message}</p>
            {!advice && <p data-slot="remediation">{error.remediation}</p>}
          </div>
          <button type="button" data-slot="retry" data-primary="" onClick={dialog.retry}>
            Try again
          </button>
          <Exits dialog={dialog} />
        </Notice>
      );
    }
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
    default:
      return <Handoff link={view.link} isStuck={view.name === "fallback"} dialog={dialog} />;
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

type OptionProps = { option: WalletOption; group: string; isLast: boolean; onChoose: () => void };

function Option({ option, group, isLast, onChoose }: OptionProps): ReactNode {
  const { connector, isRecent } = option;
  const pairs = connector.type === "pairing";
  return (
    <button
      type="button"
      data-slot={pairs ? "pairing-option" : "wallet-option"}
      data-availability={group === "installed" ? "installed" : "available"}
      data-return={isLast ? "" : undefined}
      onClick={onChoose}
    >
      {pairs ? (
        <span data-slot="wallet-icon">
          <Icon name="qr" />
        </span>
      ) : (
        <WalletIcon {...connector} />
      )}
      <span data-slot="wallet-name">{pairs ? "Scan QR code" : connector.name}</span>
      {pairs && <span data-slot="wallet-hint">{connector.name}</span>}
      {isRecent && <span data-slot="recent">Recent</span>}
      <Icon name="next" />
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
      <a href="https://ethereum.org/wallets/" target="_blank" rel="noreferrer">
        Learn about wallets
        <Icon name="external" />
      </a>
    </p>
  );
}

/** A centred message about one wallet. */
function Notice(props: { icon: ReactNode; isBusy?: boolean; children: ReactNode }): ReactNode {
  const { icon, isBusy = false, children } = props;
  return (
    <div data-slot="notice">
      <span data-slot="notice-icon">{icon}</span>
      {isBusy && <span data-slot="progress" />}
      {children}
    </div>
  );
}

function Exits({ dialog }: { dialog: ConnectDialogState }): ReactNode {
  return (
    <div data-slot="exits">
      <button type="button" data-slot="choose-wallet" onClick={dialog.back}>
        Choose another wallet
      </button>
      <CancelButton />
    </div>
  );
}

function CancelButton(): ReactNode {
  return <Dialog.Close data-slot="cancel">Cancel</Dialog.Close>;
}

function Pairing({ view }: { view: ConnectView & { name: "qr" } }): ReactNode {
  const { uri, expiresAt } = view;
  return (
    <div data-slot="notice">
      {uri === undefined ? (
        <div data-slot="qr-placeholder" role="status">
          Preparing code…
        </div>
      ) : (
        <QrCode slot="pairing-qr" label="Pairing QR code" text={uri} />
      )}
      <p data-slot="status">Scan this code with the wallet on your phone.</p>
      {expiresAt !== undefined && (
        <p data-slot="expiry">
          Expires in <Countdown until={expiresAt} />
        </p>
      )}
      <div data-slot="exits">
        {uri !== undefined && (
          <CopyButton slot="copy-uri" text={uri} announcement="Pairing link copied">
            Copy link
          </CopyButton>
        )}
        <CancelButton />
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
    <span role="timer">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

type HandoffProps = { link: MobileLink; isStuck: boolean; dialog: ConnectDialogState };

function Handoff({ link, isStuck, dialog }: HandoffProps): ReactNode {
  const { wallet, href, installUrl } = link;
  return (
    <Notice icon={<WalletIcon {...wallet} />} isBusy={!isStuck}>
      <p data-slot="status">
        {isStuck
          ? `${wallet.name} may not be installed on this device.`
          : "Approve the connection there, then come back to this page."}
      </p>
      {isStuck && installUrl !== undefined && (
        <a data-slot="install" data-primary="" href={installUrl} target="_blank" rel="noreferrer">
          Install {wallet.name}
          <Icon name="external" />
        </a>
      )}
      <a
        data-slot="mobile-link"
        data-availability={href === undefined ? "preparing" : "available"}
        data-plain=""
        href={href}
        onClick={() => dialog.follow(wallet.id)}
      >
        Open {wallet.name} again
      </a>
      <div data-slot="exits">
        {isStuck && href !== undefined && (
          <CopyButton slot="copy-link" text={href} announcement="Link copied">
            Copy link
          </CopyButton>
        )}
        {isStuck ? (
          <button type="button" data-slot="show-qr" onClick={dialog.showCode}>
            Show QR code
          </button>
        ) : (
          <CancelButton />
        )}
      </div>
    </Notice>
  );
}
