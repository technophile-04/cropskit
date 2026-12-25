import { type ConnectDialog, useConnectDialog } from "@cropskit/react";
import { AccountPanel, ConnectPanel } from "@cropskit/ui";
import type { ReactNode } from "react";

type WalletPanelsProps = {
  dialog: ConnectDialog;
  resolveEns?: boolean | undefined;
  showBalance?: boolean;
  onClose?: (() => void) | undefined;
};

/** The dialog and the account of the kit, laid out in the page, where a visitor sees every step. */
export function WalletPanels({ dialog, onClose, ...account }: WalletPanelsProps): ReactNode {
  return (
    <>
      <ConnectPanel dialog={dialog} onClose={onClose} />
      {/* The other panel first says that it worked. */}
      {!dialog.isOpen && <AccountPanel {...account} onClose={onClose} />}
    </>
  );
}

/** The same, for an app that has nothing else to do with the dialog. */
export const WalletApp = ({ resolveEns }: { resolveEns?: boolean }): ReactNode => (
  <WalletPanels dialog={useConnectDialog()} resolveEns={resolveEns} />
);
