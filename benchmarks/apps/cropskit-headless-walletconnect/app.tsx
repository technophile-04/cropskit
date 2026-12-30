import { encodeQr, renderQrSvg } from "@cropskit/core/pairing";
import {
  type ConnectDialog,
  useConnectDialog,
  useDisconnectWallet,
  useWallet,
} from "@cropskit/react";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef } from "react";
import { createConfig, http, injected, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [injected(), walletConnectWallet({ projectId: "00000000000000000000000000000000" })],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

function PairingCode({ uri }: { uri: string }): ReactNode {
  const image = `data:image/svg+xml,${encodeURIComponent(renderQrSvg(encodeQr(uri)))}`;
  return (
    <>
      <img src={image} alt="Scan this code with your phone" width="240" height="240" />
      <button type="button" onClick={() => void navigator.clipboard.writeText(uri)}>
        Copy link
      </button>
    </>
  );
}

function View({ view, choose, retry, back }: ConnectDialog): ReactNode {
  switch (view.name) {
    case "picker":
      return (
        <ul>
          {view.groups.flatMap(({ wallets }) =>
            wallets.map(({ connector, isRecent }) => (
              <li key={connector.uid}>
                <button type="button" onClick={() => choose(connector)}>
                  {connector.icon && <img src={connector.icon} alt="" width="24" height="24" />}
                  {connector.name} {isRecent && "(last used)"}
                </button>
              </li>
            )),
          )}
        </ul>
      );
    case "empty":
      return <p>No wallet found. Install a browser wallet, and it appears here.</p>;
    case "pending":
      return (
        <>
          <p role="status">
            {view.delayed
              ? `Still waiting. Look for a hidden ${view.connector.name} window.`
              : `Approve the request in ${view.connector.name}.`}
          </p>
          <button type="button" onClick={back}>
            Cancel
          </button>
        </>
      );
    case "error":
      return (
        <>
          <p role="alert">{view.error.message}</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
          <button type="button" onClick={back}>
            Back
          </button>
        </>
      );
    case "connected":
      return <p role="status">Connected.</p>;
    case "qr":
      return (
        <>
          {view.uri === undefined ? (
            <p role="status">Preparing a pairing code.</p>
          ) : (
            <PairingCode uri={view.uri} />
          )}
          <button type="button" onClick={back}>
            Cancel
          </button>
        </>
      );
    case "expired":
      return (
        <>
          <p role="alert">This code has expired.</p>
          <button type="button" onClick={retry}>
            New code
          </button>
          <button type="button" onClick={back}>
            Back
          </button>
        </>
      );
    // The other views need `mobileWallets`.
    default:
      return null;
  }
}

function Trigger({ onConnect }: { onConnect: () => void }): ReactNode {
  const wallet = useWallet();
  const disconnect = useDisconnectWallet();
  if (wallet.status === "loading")
    return (
      <button type="button" disabled>
        …
      </button>
    );
  if (wallet.status === "disconnected")
    return (
      <button type="button" onClick={onConnect}>
        Connect wallet
      </button>
    );
  return (
    <button type="button" onClick={() => void disconnect()}>
      {wallet.status === "unsupported-chain" && "Unsupported network. "}
      Disconnect {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
    </button>
  );
}

function Wallet(): ReactNode {
  const dialog = useConnectDialog();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.isOpen) ref.current?.showModal();
    else ref.current?.close();
  }, [dialog.isOpen]);
  return (
    <>
      <Trigger onConnect={() => dialog.setOpen(true)} />
      <dialog
        ref={ref}
        aria-labelledby="title"
        onClose={() => {
          // It also closes while a wallet shows its own window, which must not call off the attempt.
          if (dialog.isOpen) dialog.setOpen(false);
        }}
      >
        <h2 id="title">Connect a wallet</h2>
        <View {...dialog} />
        <button type="button" onClick={() => dialog.setOpen(false)}>
          Close
        </button>
      </dialog>
    </>
  );
}

export function App() {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <Wallet />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
