"use client";

import { VERSION } from "@cropskit/core";
import { useConnectFlow, useDisconnectWallet, useWallet, useWallets } from "@cropskit/react";
import { useChainId } from "wagmi";

/** Everything an app does with a wallet. Copied into each fixture, so that all of them do the same. */
export function Wallet() {
  const wallet = useWallet();
  const wallets = useWallets();
  const { attempt, connect } = useConnectFlow();
  const disconnect = useDisconnectWallet();

  return (
    <section data-client-version={VERSION} data-status={wallet.status} data-chain={useChainId()}>
      {"address" in wallet && <button onClick={() => void disconnect()}>{wallet.address}</button>}
      {attempt.status === "failed" && <p role="alert">{attempt.error.message}</p>}
      {wallet.status === "disconnected" &&
        wallets.map(({ connector }) => (
          <button key={connector.uid} onClick={() => connect(connector)}>
            {connector.name}
          </button>
        ))}
    </section>
  );
}
