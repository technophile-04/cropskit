import type { ConnectDialog } from "@cropskit/react";
import { AccountPanel, ConnectPanel } from "@cropskit/ui";
import type { ReactNode } from "react";

type WalletPanelsProps = {
  dialog: ConnectDialog;
  showBalance?: boolean;
};

/** The dialog and the account of the kit, laid out in the page, where a visitor sees every step. */
export function WalletPanels({ dialog, showBalance }: WalletPanelsProps): ReactNode {
  return (
    <>
      <ConnectPanel dialog={dialog} />
      {/* The other panel first says that it worked. */}
      {!dialog.isOpen && <AccountPanel showBalance={showBalance} />}
    </>
  );
}
