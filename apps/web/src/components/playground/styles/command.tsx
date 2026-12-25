import "./command.css";
import { encodeQr, renderQrSvg } from "@cropskit/core/pairing";
import {
  type ConnectDialog,
  useConnectDialog,
  useDisconnectWallet,
  useWallet,
  useWallets,
} from "@cropskit/react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { useChains, useEnsName, useSwitchChain } from "wagmi";

type Command = {
  label: string;
  hint?: string | undefined;
  icon?: string | undefined;
  run: () => unknown;
};
type Screen = { view: string; status: string; commands: Command[]; uri?: string | undefined };

const KEYS = /Mac|iP/.test(navigator.platform) ? "⌘K" : "Ctrl K";
const shorten = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** The wallet, and what it is called. */
function useAccount() {
  const wallet = useWallet();
  const address = "address" in wallet ? wallet.address : undefined;
  const { data: ens } = useEnsName({ address, chainId: 1 });
  const name = address && (ens ?? shorten(address));
  const chain = wallet.status === "connected" ? wallet.chain : undefined;
  return { status: wallet.status, address, name, chain };
}

/** What to say, and what can be done, for wherever the user is. */
function useScreen({ isOpen, view, choose, retry, back }: ConnectDialog): Screen {
  const { address, name, chain } = useAccount();
  const wallets = useWallets();
  const chains = useChains();
  const network = useSwitchChain();
  const disconnect = useDisconnectWallet();
  const [copied, setCopied] = useState<{ text: string; hint: string }>();
  const copy = (label: string, text: string): Command => ({
    label,
    hint: copied?.text === text ? copied.hint : undefined,
    run: () =>
      navigator.clipboard.writeText(text).then(
        () => setCopied({ text, hint: "Copied" }),
        () => setCopied({ text, hint: "Couldn’t copy" }),
      ),
  });

  if (address && !isOpen) {
    const others = chains.filter(({ id }) => id !== chain?.id);
    return {
      view: "account",
      status: network.isPending
        ? "Confirm in your wallet…"
        : network.isError
          ? "The network did not change."
          : `${name} on ${chain?.name ?? "an unsupported network"}`,
      commands: [
        ...others.map(({ id, name: to }) => ({
          label: `Switch to ${to}`,
          run: () => network.mutate({ chainId: id }),
        })),
        copy("Copy address", address),
        { label: "Disconnect", run: disconnect },
      ],
    };
  }
  const goBack = { label: "Choose another wallet", run: back };
  switch (view.name) {
    case "pending": {
      const { connector, delayed } = view;
      const status = delayed
        ? `Still waiting for ${connector.name}. Unlock it, or look for a hidden prompt.`
        : `Approve the request in ${connector.name}…`;
      return { view: view.name, status, commands: [goBack] };
    }
    case "qr": {
      const { uri } = view;
      const commands = uri ? [copy("Copy link", uri), goBack] : [goBack];
      return { view: view.name, status: "Scan this with the wallet on your phone.", commands, uri };
    }
    case "error": {
      const isDeclined = view.error.code === "E_USER_REJECTED";
      const status = isDeclined
        ? "You declined the request."
        : `${view.connector.name} did not connect.`;
      const again = { label: "Try again", hint: view.error.code, run: retry };
      return { view: view.name, status, commands: [again, goBack] };
    }
    case "expired":
      return {
        view: view.name,
        status: "The code expired.",
        commands: [{ label: "Get a new code", run: retry }, goBack],
      };
    case "connected":
      return { view: view.name, status: "Connected", commands: [] };
    default:
      return {
        view: "picker",
        status: wallets.length > 0 ? "Connect a wallet" : "No wallet in this browser.",
        commands: wallets.map(({ connector, isRecent }) => ({
          label: connector.name,
          hint: isRecent ? "Last used" : undefined,
          icon: connector.icon,
          run: () => choose(connector),
        })),
      };
  }
}

type PaletteProps = { dialog: ConnectDialog; onClose: () => void };

/** Everything that a wallet can do, as a list to type into. */
export function CommandPalette({ dialog, onClose }: PaletteProps): ReactNode {
  const { view, status, commands, uri } = useScreen(dialog);
  const [typed, setTyped] = useState({ view, query: "", index: 0 });
  // Each screen starts out with nothing typed.
  const { query, index } = typed.view === view ? typed : { query: "", index: 0 };
  const found = commands.filter(({ label }) =>
    label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const active = Math.min(index, found.length - 1);
  const id = useId();

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined && found.length > 0)
      setTyped({ view, query, index: (active + step + found.length) % found.length });
    else if (event.key === "Enter") found[active]?.run();
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
  };
  return (
    <div className="command-palette" data-view={view}>
      <p className="command-status" role="status">
        {status}
      </p>
      {view === "qr" && (
        <div className="command-code">
          {uri && (
            <div
              role="img"
              aria-label="Pairing code"
              // It draws numbers and nothing else, so there is nothing to inject.
              dangerouslySetInnerHTML={{ __html: renderQrSvg(encodeQr(uri)) }}
            />
          )}
        </div>
      )}
      <input
        role="combobox"
        aria-label="Command"
        aria-expanded="true"
        aria-controls={id}
        aria-activedescendant={found[active] && `${id}-${active}`}
        placeholder="Type a command"
        value={query}
        onChange={(event) => setTyped({ view, query: event.target.value, index: 0 })}
        onKeyDown={onKeyDown}
      />
      <button type="button" onClick={onClose}>
        Close
      </button>
      <ul id={id} role="listbox" aria-label="Commands">
        {found.map(({ label, hint, icon, run }, at) => (
          <li
            key={label}
            id={`${id}-${at}`}
            role="option"
            aria-selected={at === active}
            onPointerMove={() => at !== active && setTyped({ view, query, index: at })}
            onClick={run}
          >
            {icon && <img src={icon} alt="" />}
            {label}
            {hint && <small>{hint}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function showModal(node: HTMLDialogElement | null): (() => void) | undefined {
  node?.showModal();
  // Closing it gives the focus back.
  return () => node?.close();
}

/** One button for all of it. It says who is connected, and opens the palette. */
export function CommandButton(): ReactNode {
  const { status, name, chain } = useAccount();
  const dialog = useConnectDialog();
  const [isMenuOpen, setMenuOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const isConnected = name !== undefined;
  if (isMenuOpen && !isConnected) setMenuOpen(false);

  const open = (): void => (isConnected ? setMenuOpen(true) : dialog.setOpen(true));
  const close = (): void => {
    setMenuOpen(false);
    dialog.setOpen(false);
  };
  const onKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "k" || !(event.metaKey || event.ctrlKey)) return;
    // Out of sight, the keys belong to the page.
    const { top = 0, bottom = 0 } = trigger.current?.getBoundingClientRect() ?? {};
    if (bottom <= 0 || top >= innerHeight) return;
    event.preventDefault();
    open();
  });
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="command-trigger"
        data-state={status}
        disabled={status === "loading"}
        onClick={open}
      >
        {name ?? "Connect wallet"}
        {isConnected && <span>{chain?.name ?? "Unsupported network"}</span>}
        <kbd>{KEYS}</kbd>
      </button>
      {(dialog.isOpen || isMenuOpen) && (
        <dialog ref={showModal} aria-label="Wallet" onCancel={close}>
          <CommandPalette dialog={dialog} onClose={close} />
        </dialog>
      )}
    </>
  );
}
