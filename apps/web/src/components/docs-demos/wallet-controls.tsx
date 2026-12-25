import { type ConnectDialog, useDisconnectWallet, useWallet } from "@cropskit/react";

export function WalletControls({ dialog }: { dialog: ConnectDialog }) {
  const wallet = useWallet();
  const disconnect = useDisconnectWallet();
  const { isOpen, setOpen, view, choose, retry, back } = dialog;

  if (wallet.status === "loading") return <button disabled>Loading</button>;
  if (wallet.status !== "disconnected")
    return <button onClick={() => void disconnect()}>Disconnect</button>;
  if (!isOpen) return <button onClick={() => setOpen(true)}>Connect</button>;
  if (view.name === "picker")
    return view.groups
      .flatMap(({ wallets }) => wallets)
      .map(({ connector }) => (
        <button key={connector.uid} onClick={() => choose(connector)}>
          {connector.name}
        </button>
      ));
  return (
    <>
      {view.name === "error" && <button onClick={retry}>Try again</button>}
      <button onClick={back}>Back from {view.name}</button>
    </>
  );
}
