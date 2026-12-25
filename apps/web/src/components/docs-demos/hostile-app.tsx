import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import type { ReactNode, RefObject } from "react";
import { mainnet } from "wagmi/chains";
import { WalletPanels } from "@/components/wallet-panels";

/** Everything of the kit that a Hostile Wallet can upset. */
export function HostileApp({ portal }: { portal: RefObject<HTMLElement | null> }): ReactNode {
  const dialog = useConnectDialog();
  return (
    <>
      <ConnectButton portalContainer={portal} />
      <WalletPanels dialog={dialog} />
      <NetworkSwitcher chainId={mainnet.id} />
    </>
  );
}
