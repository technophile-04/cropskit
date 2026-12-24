import { pairingConnector } from "@cropskit/core/pairing";
import { mockWallet } from "@cropskit/testing";
import { onTestFinished, vi } from "vite-plus/test";
import type { CreateConnectorFn } from "wagmi";

/** A phone behind a relay. Its codes have the length and the parameters of WalletConnect's. */
export function phone({ codeLastsMs = 300_000 }: { codeLastsMs?: number } = {}) {
  const pairings: {
    uri: string;
    signal: AbortSignal;
    approve(): void;
    fail(error: Error): void;
  }[] = [];
  const { provider } = mockWallet({ isAuthorized: true });
  const connector: CreateConnectorFn = pairingConnector({
    name: "WalletConnect",
    transport: {
      id: "walletConnect",
      connect: ({ onUri, signal }) =>
        new Promise((resolve, reject) => {
          const topic = String(pairings.length + 1).padStart(64, "7f6e504b");
          const expiry = Math.floor((Date.now() + codeLastsMs) / 1_000);
          const uri = `wc:${topic}@2?expiryTimestamp=${expiry}&relay-protocol=irn&symKey=${"587d5484ce2a2a6e".repeat(4)}`;
          pairings.push({ uri, signal, approve: () => resolve(provider), fail: reject });
          setTimeout(() => onUri(uri), 50);
        }),
    },
  });
  return {
    connector,
    uri: () => pairings.at(-1)?.uri ?? "",
    approve: () => pairings.at(-1)?.approve(),
    fail: (error: Error) => pairings.at(-1)?.fail(error),
    count: () => pairings.length,
    active: () => pairings.filter(({ signal }) => !signal.aborted).length,
  };
}

/** Has the page believe it runs on an iPhone. */
export function pretendIphone(): void {
  const agent = vi
    .spyOn(navigator, "userAgent", "get")
    .mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)");
  onTestFinished(() => agent.mockRestore());
}
