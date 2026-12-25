import { useConnectDialog, useDisconnectWallet, useWallet } from "@cropskit/react";
import { AccountPanel, ConnectPanel, NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useState } from "react";
import { useConnect, useConnectors } from "wagmi";
import { mainnet } from "wagmi/chains";
import { useSlot } from "@/lib/sandbox/use-slot";
import { MODAL } from "./on-stage";
import type { StateId } from "./state-ids";
import { CommandPalette } from "./styles/command";

type PreviewProps = {
  /** The state that the visitor asked for. */
  id: StateId;
  isHeadless: boolean;
  stage: RefObject<HTMLElement | null>;
  delayedMs: number | undefined;
  /** The user of the sandbox approved this page before, so that connecting takes no time. */
  approve: (() => void) | undefined;
  onClose: () => void;
};

/**
 * One state of the kit, right on the stage. Only for an app of the sandbox, whose wallets do as they
 * are told. Give it another `key` for each time that it is asked for.
 */
export function Preview(props: PreviewProps): ReactNode {
  const { id, isHeadless, onClose } = props;
  const { showsAccount, isAside, dialog } = useStaged(props);
  if (isAside) return null;
  if (isHeadless)
    return showsAccount || dialog.isOpen ? (
      <CommandPalette dialog={dialog} onClose={onClose} />
    ) : null;
  return (
    <>
      {id === "wrong-network" && <NetworkSwitcher chainId={mainnet.id} />}
      {showsAccount ? (
        <AccountPanel showBalance resolveEns onClose={onClose} />
      ) : (
        <ConnectPanel dialog={dialog} onClose={onClose} />
      )}
    </>
  );
}

/** Brings the app to a state, and then follows wherever the visitor takes it. */
function useStaged({ id, stage, delayedMs, approve }: PreviewProps) {
  const wallet = useWallet();
  const dialog = useConnectDialog({ delayedMs });
  const connectors = useConnectors();
  const { mutateAsync: connect } = useConnect();
  const disconnect = useDisconnectWallet();
  const [hasArrived, setHasArrived] = useState(false);
  // A wallet takes one request at a time, and a phone shows one code.
  const isAside = useSlot(stage, MODAL) !== null;

  const isConnected = "address" in wallet;
  const needsAccount = id === "account" || id === "wrong-network";

  const arrive = useEffectEvent(async (visit: AbortSignal) => {
    const [first] = connectors;
    if (needsAccount && !isConnected && first) {
      approve?.();
      await connect({ connector: first });
    } else if (!needsAccount) {
      if (isConnected) await disconnect();
      // The visitor was faster, and nobody would call off what starts now.
      if (visit.aborted) return;
      const wanted = id === "qr" ? connectors.find(({ type }) => type === "pairing") : first;
      if (id === "connect" || !wanted) dialog.browse();
      else dialog.choose(wanted);
    }
    setHasArrived(true);
  });
  const leave = useEffectEvent(() => dialog.setOpen(false));
  const isLoading = wallet.status === "loading";
  useEffect(() => {
    if (isLoading) return undefined;
    const visit = new AbortController();
    void arrive(visit.signal);
    return () => {
      visit.abort();
      leave();
    };
  }, [isLoading]);
  useEffect(() => {
    if (isAside) leave();
  }, [isAside]);

  // The panel of the kit does this by itself.
  const reopen = useEffectEvent(() => {
    if (!dialog.isOpen) dialog.browse();
  });
  const isOver = hasArrived && !isAside && wallet.status === "disconnected";
  useEffect(() => {
    if (isOver) reopen();
  }, [isOver]);

  // The dialog first says that it worked.
  const showsAccount = hasArrived ? isConnected && !dialog.isOpen : needsAccount;
  return { showsAccount, isAside, dialog };
}
