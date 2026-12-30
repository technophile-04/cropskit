import { useConnectDialog, useDisconnectWallet, useWallet } from "@cropskit/react";
import { AccountPanel, ConnectPanel, NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useLayoutEffect } from "react";
import { useConnect, useConnectors } from "wagmi";
import { mainnet } from "wagmi/chains";
import { useSlot } from "@/lib/sandbox/use-slot";
import { MODAL, type StageRequest } from "./on-stage";
import { CommandPalette } from "./styles/command";

type PreviewProps = {
  /** The state that the visitor asked for. */
  request: StageRequest;
  /** It gets ready out of sight, or behind the last state. */
  isShown: boolean;
  /** Whether it got to that state. From then on, it follows wherever the visitor takes it. */
  isReady: boolean;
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
  const { request, isShown, isHeadless, onClose } = props;
  const { panel, dialog } = useStaged(props);
  if (!panel || !isShown) return null;
  if (isHeadless) return <CommandPalette dialog={dialog} onClose={onClose} />;
  return (
    <>
      {request.id === "wrong-network" && <NetworkSwitcher chainId={mainnet.id} />}
      {panel === "account" ? (
        <AccountPanel showBalance resolveEns onClose={onClose} />
      ) : (
        <ConnectPanel dialog={dialog} onClose={onClose} />
      )}
    </>
  );
}

/** Brings the app to a state, and says so. */
function useStaged(props: PreviewProps) {
  const { request, isShown, isReady, stage, delayedMs, approve, onReady } = props;
  const { id } = request;
  const wallet = useWallet();
  const dialog = useConnectDialog({ delayedMs });
  const connectors = useConnectors();
  const { mutate: connect } = useConnect();
  const disconnect = useDisconnectWallet();
  // A wallet takes one request at a time, and a phone shows one code. The dialog may also be that of
  // the last app, on its way out.
  const isAside = useSlot(stage, MODAL) !== null && isShown;

  const isLoading = wallet.status === "loading";
  const isConnected = "address" in wallet;
  const needsAccount = id === "account" || id === "wrong-network";

  const moveWallet = useEffectEvent(() => {
    const [first] = connectors;
    if (!needsAccount && isConnected) void disconnect();
    if (!needsAccount || isConnected || !first) return;
    approve?.();
    connect({ connector: first });
  });
  useEffect(() => {
    if (!isLoading) moveWallet();
  }, [isLoading, request]);

  const openDialog = useEffectEvent(() => {
    const [first] = connectors;
    const wanted = id === "qr" ? connectors.find(({ type }) => type === "pairing") : first;
    if (isReady || id === "connect" || !wanted) dialog.browse();
    else dialog.choose(wanted);
  });
  const closeDialog = useEffectEvent(() => dialog.setOpen(false));
  // Before the browser paints, and before there is a panel, which would open it on the picker.
  const needsDialog = wallet.status === "disconnected" && !isAside && (isReady || !needsAccount);
  useLayoutEffect(() => {
    if (needsDialog) openDialog();
  }, [needsDialog, request]);
  useLayoutEffect(() => closeDialog, [request]);
  useEffect(() => {
    if (isAside) closeDialog();
  }, [isAside]);

  const isThere = needsAccount ? isConnected : !isConnected && dialog.isOpen;
  const show = useEffectEvent(onReady);
  useEffect(() => {
    if (isThere && !isReady) show();
  }, [isThere, isReady, request]);

  const isOpening = needsDialog && !dialog.isOpen;
  // The dialog first says that it worked.
  const panel = isConnected && !dialog.isOpen ? "account" : "connect";
  return { panel: isAside || isOpening ? undefined : panel, dialog };
}
