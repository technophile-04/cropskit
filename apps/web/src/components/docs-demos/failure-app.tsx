import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import type { ReactNode, RefObject } from "react";
import { mainnet } from "wagmi/chains";
import { WalletPanels } from "@/components/wallet-panels";

export function FailureApp({ portal }: { portal: RefObject<HTMLElement | null> }): ReactNode {
  const dialog = useConnectDialog();
  return (
    <>
      <ConnectButton portalContainer={portal} />
      <WalletPanels dialog={dialog} />
      <NetworkSwitcher chainId={mainnet.id} />
    </>
  );
}
