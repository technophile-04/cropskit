import { encodeQr, renderQrSvg, warmUp } from "@cropskit/core/pairing";
import {
  type ConnectDialog,
  type ConnectView,
  useConnectDialog,
  useDisconnectWallet,
  useWallet,
  type WalletOption,
} from "@cropskit/react";
import { Blockie } from "@cropskit/ui";
import { type ReactNode, useEffect, useEffectEvent, useMemo } from "react";
import type { Address } from "viem";
import { useBalance } from "wagmi";
import { useCopy } from "@/lib/use-copy";
import { shortEther } from "./transfer";
import { useNamed } from "./use-recipient";

/** The line glyphs of `@cropskit/ui`, which sizes them by `data-icon`. */
const GLYPHS = {
  back: "m15 18-6-6 6-6",
  check: "M20 6 9 17l-5-5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  external: "M14 4h6v6m0-6-9 9m7 2v5H4V6h5",
  leave: "M10 4H4v16h6m5-12 4 4-4 4m4-4H9",
  qr: "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h2v2m4-2v6h-6",
  wallet: "M17 7V3H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5m14 9v.01",
};

function Icon({ name }: { name: keyof typeof GLYPHS }): ReactNode {
  return (
    <svg data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

const HEADINGS: Record<string, string> = {
  installed: "Installed",
  other: "Wallets",
  mobile: "Mobile wallet",
};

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

const TITLES: Partial<Record<ConnectView["name"], string>> = {
  pending: "Waiting for approval…",
  qr: "Pair with your phone",
  expired: "Pairing code expired",
  empty: "No wallet found",
  error: "Couldn’t connect",
  connected: "Connected",
};

/**
 * The connect dialog and the account of `@cropskit/ui`, laid out in the page, where a visitor can
 * restyle them. It runs on the same hooks, slots and stylesheet, and it really connects.
 */
export function WalletPanel(): ReactNode {
  const wallet = useWallet();
  const dialog = useConnectDialog();
  // It has no button to open it: without a wallet it is always there.
  const isMissing = wallet.status === "disconnected" && !dialog.isOpen;
  const open = useEffectEvent(() => dialog.setOpen(true));
  useEffect(() => {
    if (isMissing) open();
  }, [isMissing]);

  if (dialog.isOpen) return <Connect dialog={dialog} />;
  if (!("address" in wallet))
    return (
      <Panel title="Restoring wallet" view="loading" state="idle">
        <div data-slot="notice">
          <span data-slot="skeleton" />
        </div>
      </Panel>
    );
  return (
    <Panel title="Account" view="account" state="connected">
      <Account
        address={wallet.address}
        chain={wallet.status === "connected" ? wallet.chain : undefined}
      />
    </Panel>
  );
}

type PanelProps = {
  title: string;
  view: string;
  state: string;
  error?: string | undefined;
  onBack?: (() => void) | undefined;
  children: ReactNode;
};

function Panel({ title, view, state, error, onBack, children }: PanelProps): ReactNode {
  return (
    <section
      className="pg-panel"
      aria-label="Wallet"
      data-cropskit=""
      data-slot="connect-modal"
      data-view={view}
      data-state={state}
      data-error-code={error}
    >
      <div data-slot="header">
        {onBack && (
          <button type="button" data-slot="back" aria-label="Back" onClick={onBack}>
            <Icon name="back" />
          </button>
        )}
        <h3 data-slot="title">{title}</h3>
      </div>
      <div data-slot="view">{children}</div>
    </section>
  );
}

function Connect({ dialog }: { dialog: ConnectDialog }): ReactNode {
  const { view } = dialog;
  const state = STATES[view.name];
  return (
    <Panel
      title={TITLES[view.name] ?? "Connect wallet"}
      view={view.name}
      state={state}
      error={view.name === "error" ? view.error.code : undefined}
      onBack={state === "pending" || state === "failed" ? dialog.back : undefined}
    >
      <ConnectBody view={view} dialog={dialog} />
    </Panel>
  );
}

function ConnectBody({ view, dialog }: { view: ConnectView; dialog: ConnectDialog }): ReactNode {
  switch (view.name) {
    case "picker":
      return view.groups.map(({ group, wallets }) => {
        const heading = HEADINGS[group] ?? group;
        return (
          <div key={group} data-slot="wallet-group" role="group" aria-label={heading}>
            <p data-slot="group-heading" aria-hidden="true">
              {heading}
            </p>
            <div data-slot="group-options">
              {wallets.map((option) => (
                <Option key={option.connector.uid} option={option} onChoose={dialog.choose} />
              ))}
            </div>
          </div>
        );
      });
    case "empty":
      return (
        <div data-slot="notice">
          <span data-slot="notice-icon">
            <Icon name="wallet" />
          </span>
          <p data-slot="status">This browser has no wallet that this page can use.</p>
        </div>
      );
    case "pending":
      return <Attempt {...view.connector} outcome={undefined} isDelayed={view.delayed} />;
    case "connected":
      return "connector" in view.from ? (
        <Attempt {...view.from.connector} outcome="connected" />
      ) : null;
    case "error":
      return (
        <Attempt {...view.connector} outcome="failed">
          <p data-slot="status" role="alert">
            {view.error.message}
          </p>
          <button type="button" data-slot="retry" data-primary="" onClick={dialog.retry}>
            Try again
          </button>
        </Attempt>
      );
    case "expired":
      return (
        <div data-slot="notice">
          <p data-slot="status">Codes only last a few minutes. Get a new one to carry on.</p>
          <button type="button" data-slot="refresh" data-primary="" onClick={dialog.retry}>
            Get a new code
          </button>
        </div>
      );
    case "qr":
      return <Pairing uri={view.uri} icon={view.connector.icon} />;
    default:
      return null;
  }
}

function WalletIcon({ name, icon }: { name: string; icon?: string | undefined }): ReactNode {
  return (
    <span data-slot="wallet-icon" aria-hidden="true">
      {/* Wallets pad their icons with spaces and line breaks. */}
      {icon ? <img src={icon.trim()} alt="" /> : name.charAt(0).toUpperCase()}
    </span>
  );
}

type OptionProps = { option: WalletOption; onChoose: ConnectDialog["choose"] };

function Option({ option: { connector }, onChoose }: OptionProps): ReactNode {
  const pairs = connector.type === "pairing";
  const warm = (): void => warmUp(connector);
  return (
    <button
      type="button"
      data-slot={pairs ? "pairing-option" : "wallet-option"}
      onPointerEnter={warm}
      onFocus={warm}
      onClick={() => onChoose(connector)}
    >
      <WalletIcon name={connector.name} icon={connector.icon} />
      <span data-slot="wallet-name">{pairs ? "Scan QR code" : connector.name}</span>
      {pairs && <span data-slot="wallet-hint">{connector.name}</span>}
    </button>
  );
}

type AttemptProps = {
  name: string;
  icon?: string | undefined;
  outcome: "connected" | "failed" | undefined;
  isDelayed?: boolean;
  children?: ReactNode;
};

/** One wallet, from asking it to its answer. */
function Attempt({ name, icon, outcome, isDelayed, children }: AttemptProps): ReactNode {
  const waiting = isDelayed
    ? "Still waiting? Unlock your wallet and check for a hidden prompt."
    : `Confirm the connection in ${name}.`;
  return (
    <div data-slot="notice" data-delayed={isDelayed}>
      <span data-slot="notice-icon" data-outcome={outcome}>
        <WalletIcon name={name} icon={icon} />
        <svg data-slot="progress" viewBox="0 0 80 80" aria-hidden="true">
          <rect x="2" y="2" width="76" height="76" />
          <rect x="2" y="2" width="76" height="76" pathLength="100" />
        </svg>
        {outcome === "connected" && <Icon name="check" />}
      </span>
      {children ?? (
        <p data-slot="status" role="status">
          {outcome === "connected" ? `${name} is connected.` : waiting}
        </p>
      )}
    </div>
  );
}

type PairingProps = { uri: string | undefined; icon: string | undefined };

function Pairing({ uri, icon }: PairingProps): ReactNode {
  const svg = useMemo(
    () => uri && { __html: renderQrSvg(encodeQr(uri), { isRounded: true, hasHole: true }) },
    [uri],
  );
  return (
    <div data-slot="notice">
      <div
        data-slot={svg ? "pairing-qr" : "qr-placeholder"}
        role={svg && "img"}
        aria-label={svg && "Pairing QR code"}
      >
        {/* `renderQrSvg` writes nothing but numbers into its markup. */}
        {svg && <div data-slot="qr-modules" dangerouslySetInnerHTML={svg} />}
        <span data-slot="qr-badge">
          <WalletIcon name="Phone" icon={icon} />
        </span>
      </div>
      <p data-slot="status">Scan this code with the wallet on your phone.</p>
      <div data-slot="exits">
        <CopyText slot="copy-uri" text={uri}>
          Copy link
        </CopyText>
      </div>
    </div>
  );
}

type CopyTextProps = { slot: string; text: string | undefined; children: ReactNode };

function CopyText({ slot, text, children }: CopyTextProps): ReactNode {
  const { outcome, copy } = useCopy();
  return (
    <button
      type="button"
      data-slot={slot}
      data-outcome={outcome}
      disabled={text === undefined}
      onClick={() => {
        if (text !== undefined) void copy(text);
      }}
    >
      {outcome === "failed" ? "Couldn’t copy" : children}
      <span data-slot="copy-icon">
        <Icon name="copy" />
        <Icon name="check" />
      </span>
      <span role="status" data-visually-hidden="">
        {outcome === "copied" && "Copied"}
      </span>
    </button>
  );
}

type Chain = {
  id: number;
  name: string;
  blockExplorers?: { default: { url: string } } | undefined;
};

function Account({ address, chain }: { address: Address; chain: Chain | undefined }): ReactNode {
  const { name, avatar } = useNamed(address);
  const disconnect = useDisconnectWallet();
  const { data: balance } = useBalance({
    address,
    chainId: chain?.id,
    query: { enabled: chain !== undefined },
  });
  const explorer = chain?.blockExplorers?.default.url;
  return (
    <>
      <div data-slot="identity">
        <div data-slot="portrait">
          <span data-slot="avatar" aria-hidden="true">
            {avatar ? <img src={avatar} alt="" /> : <Blockie address={address} />}
          </span>
        </div>
        {name !== undefined && <p data-slot="ens">{name}</p>}
        <CopyText slot="copy-address" text={address}>
          <span data-visually-hidden="">Copy address </span>
          <span data-slot="fingerprint">{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
        </CopyText>
        <p data-slot="balance">
          {balance && `${shortEther(balance.value)} ${balance.symbol} · `}
          {chain?.name ?? "Unsupported network"}
        </p>
      </div>
      <div data-slot="account-actions">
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
        <button type="button" data-slot="disconnect" onClick={() => void disconnect()}>
          <Icon name="leave" />
          Disconnect
        </button>
      </div>
    </>
  );
}
