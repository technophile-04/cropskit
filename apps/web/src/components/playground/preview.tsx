import { useConnectDialog, useDisconnectWallet, useWallet } from "@cropskit/react";
import { AccountPanel, ConnectPanel, NetworkSwitcher } from "@cropskit/ui";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";
import { useConfig, useConnect, useConnectors } from "wagmi";
import { mainnet } from "wagmi/chains";
import { useSlot } from "@/lib/sandbox/use-slot";
import type { Phase } from "./live-stage";
import { MODAL, type StagedState } from "./on-stage";
import { CommandPalette } from "./styles/command";

type PreviewProps = {
  /** The one that the visitor asked for. */
  state: StagedState;
  /** Once it is `ready`, it follows wherever the visitor takes it. */
  phase: Phase;
  isHeadless: boolean;
  stage: RefObject<HTMLElement | null>;
  delayedMs: number | undefined;
  /** The user of the sandbox approved this page before, so that connecting takes no time. */
  approve: (() => void) | undefined;
  onReady: () => void;
  onClose: () => void;
};

/**
 * One state of the kit, right on the stage. Only for an app of the sandbox, whose wallets do as they
 * are told.
 */
export function Preview(props: PreviewProps): ReactNode {
  const { state, phase, isHeadless, onClose } = props;
  const { panel, dialog } = useStaged(props);
  if (!panel || phase === "hidden") return null;
  if (isHeadless) return <CommandPalette dialog={dialog} onClose={onClose} />;
  return (
    <>
      {state.id === "wrong-network" && <NetworkSwitcher chainId={mainnet.id} />}
      {panel === "account" ? (
        <AccountPanel showBalance resolveEns onClose={onClose} />
      ) : (
        <ConnectPanel dialog={dialog} onClose={onClose} />
      )}
    </>
  );
}

/** The apps of the sandbox share its wallets, also with the one before. So does this queue. */
let lastTurn = Promise.resolve();

/** Runs `move`, which may not reject, once the wallets are done with all that came before. */
function inTurn(move: () => Promise<void>): Promise<void> {
  lastTurn = lastTurn.then(move);
  return lastTurn;
}

/** Brings the app to a state, and says so. */
function useStaged(props: PreviewProps) {
  const { state, phase, stage, delayedMs, approve, onReady } = props;
  const { id, count } = state;
  const isReady = phase === "ready";
  const config = useConfig();
  const wallet = useWallet();
  const dialog = useConnectDialog({ delayedMs });
  const connectors = useConnectors();
  const { mutateAsync: connect } = useConnect();
  const disconnect = useDisconnectWallet();
  // A wallet takes one request at a time, and a phone shows one code. The dialog may also be that of
  // the last app, on its way out.
  const isAside = useSlot(stage, MODAL) !== null && phase !== "hidden";

  const isLoading = wallet.status === "loading";
  const isConnected = "address" in wallet;
  const needsAccount = id === "account" || id === "wrong-network";

  /** The last state that the wallet is done moving for. */
  const [settled, setSettled] = useState<number>();
  const settle = useEffectEvent(async (visit: AbortSignal) => {
    await inTurn(async () => {
      // As it is by now. The visitor may have asked for something else since, which then has its turn.
      if (visit.aborted || needsAccount === config.state.connections.size > 0) return;
      const [first] = connectors;
      if (!needsAccount) await disconnect();
      else if (first) {
        approve?.();
        // Then the visitor sees how far it got.
        await connect({ connector: first }).catch(() => undefined);
      }
    });
    if (!visit.aborted) setSettled(count);
  });
  useEffect(() => {
    if (isLoading || isReady) return undefined;
    const visit = new AbortController();
    void settle(visit.signal);
    return () => visit.abort();
  }, [isLoading, isReady, count]);

  const openDialog = useEffectEvent(() => {
    const [first] = connectors;
    const wanted = id === "qr" ? connectors.find(({ type }) => type === "pairing") : first;
    if (isReady || id === "connect" || !wanted) dialog.browse();
    else dialog.choose(wanted);
  });
  const closeDialog = useEffectEvent(() => dialog.setOpen(false));
  // Before the browser paints, and before there is a panel, which would open it on the picker.
  const needsDialog = wallet.status === "disconnected" && !isAside && (isReady || !needsAccount);
  const [hasOpened, setHasOpened] = useState(false);
  useLayoutEffect(() => {
    if (needsDialog) openDialog();
    setHasOpened(needsDialog);
  }, [needsDialog, count]);
  useLayoutEffect(() => closeDialog, [count]);
  useEffect(() => {
    if (isAside) closeDialog();
  }, [isAside]);

  const isThere = settled === count && (needsAccount ? isConnected : !isConnected && dialog.isOpen);
  const show = useEffectEvent(onReady);
  useEffect(() => {
    if (isThere && !isReady) show();
  }, [isThere, isReady, count]);

  // The visitor may close it, and still see it until something else is ready.
  const isOpening = needsDialog && !hasOpened;
  // The dialog first says that it worked.
  const panel = isConnected && !dialog.isOpen ? "account" : "connect";
  return { panel: isAside || isOpening ? undefined : panel, dialog };
}
