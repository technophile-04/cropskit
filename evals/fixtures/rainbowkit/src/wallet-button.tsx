import { ConnectButton } from "@rainbow-me/rainbowkit";

export function WalletButton() {
  return (
    <ConnectButton.Custom>
      {({ account, openAccountModal, openConnectModal, mounted }) =>
        mounted && account ? (
          <button onClick={openAccountModal}>{account.displayName}</button>
        ) : (
          <button onClick={openConnectModal}>Connect</button>
        )
      }
    </ConnectButton.Custom>
  );
}
