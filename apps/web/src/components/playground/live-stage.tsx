import "@cropskit/ui/styles.css";
import "./themes.css";
import { useWallet } from "@cropskit/react";
import { ConnectButton } from "@cropskit/ui";
import { base as baseWallet, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { WagmiProvider } from "wagmi";
import { Preview } from "./preview";
import { type AppId, SETUPS } from "./setups";
import type { StateId } from "./states";
import { useSlot } from "./use-slot";

const PHONE_WALLETS = [metaMask, rainbow, rabby, baseWallet];

/** What opens over the page, from the button. */
export type Surface = "modal" | "popover";

/** A state for the stage. The visitor may ask for the same one again. */
export type Request = { id: StateId; count: number };

type Props = {
  app: AppId;
  /** The themed part of the page. */
  stage: RefObject<HTMLElement | null>;
  /** Inside the stage, so that dialogs get the theme too. */
  portal: RefObject<HTMLElement | null>;
  /** The surfaces that the visitor has found already. */
  found: readonly Surface[];
  onFound: (surface: Surface) => void;
  request: Request | undefined;
} & Pick<ComponentProps<typeof Preview>, "onMove" | "onMissing" | "onClose">;

/** An app that is all wallet. Give it another `key` for each `app`: a config cannot change its wallets. */
export default function LiveStage(props: Props): ReactNode {
  const { app, stage, portal, found, onFound, request } = props;
  const [{ config, queryClient, scan, approve }] = useState(SETUPS[app]);
  const mobileWallets = app === "yours" ? PHONE_WALLETS : undefined;
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <div className="pg-scene">
          <ConnectButton
            showBalance
            resolveEns
            mobileWallets={mobileWallets}
            portalContainer={portal}
          />
          {request ? (
            <Preview
              key={request.count}
              id={request.id}
              // Nobody presses a button to see it wait.
              options={{ mobileWallets, delayedMs: app === "locked" ? 1_500 : undefined }}
              approve={approve}
              onMove={props.onMove}
              onMissing={props.onMissing}
              onClose={props.onClose}
            />
          ) : (
            <Cue portal={portal} found={found} onFound={onFound} />
          )}
        </div>
        {scan && <ScanButton stage={stage} onScan={scan} />}
      </QueryClientProvider>
    </WagmiProvider>
  );
}

const CUES: Record<Surface, string> = {
  modal: "Click to open the Connect Modal",
  popover: "Click to inspect Account, Receive QR & Switch Network",
};

/** Says what the button opens, until the visitor has seen that. */
function Cue({ portal, found, onFound }: Pick<Props, "portal" | "found" | "onFound">): ReactNode {
  const { status } = useWallet();
  const surface: Surface = status === "disconnected" ? "modal" : "popover";
  const isModalOpen = useSlot(portal, '[data-slot="connect-modal"]') !== null;
  const isPopoverOpen = useSlot(portal, '[data-slot="account-popover"]') !== null;
  const open = isModalOpen ? "modal" : isPopoverOpen ? "popover" : undefined;
  const onOpen = useEffectEvent(onFound);
  useEffect(() => {
    if (open) onOpen(open);
  }, [open]);
  const isShown = status !== "loading" && !open && !found.includes(surface);
  return (
    <p className="pg-cue" data-shown={isShown}>
      <svg viewBox="0 0 24 32" aria-hidden="true">
        <path d="M12 30V3M5 10l7-7 7 7" />
      </svg>
      {CUES[surface]}
    </p>
  );
}

/** The row of buttons below a pairing code. */
const EXITS =
  ':is([data-slot="connect-modal"], [data-slot="connect-panel"])[data-view="qr"] [data-slot="exits"]';

type ScanButtonProps = { stage: Props["stage"]; onScan: () => void };

/** Stands in for a phone, next to any code that the sandbox shows. */
function ScanButton({ stage, onScan }: ScanButtonProps): ReactNode {
  const exits = useSlot(stage, EXITS);
  return (
    exits &&
    createPortal(
      <button type="button" data-slot="demo-scan" data-primary="" onClick={onScan}>
        Simulate scan
      </button>,
      exits,
    )
  );
}
