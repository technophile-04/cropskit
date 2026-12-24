import { mockWallet, type MockWallet, type MockWalletOptions, rpcError } from "./mock-wallet.ts";

/** An extension that never answers whether the site is authorized. Connecting still works. */
export function hungAuthorizedWallet(options: MockWalletOptions = {}): MockWallet {
  return mockWallet({
    name: "Hung Wallet",
    id: "hung",
    isAuthorized: () => new Promise(() => {}),
    ...options,
  });
}

/**
 * A locked extension: it shares no accounts, and connecting opens an unlock prompt that nobody
 * answers. Asking again while that is open fails with `-32002`, as it does in real wallets.
 */
export function lockedWallet(options: MockWalletOptions = {}): MockWallet {
  return mockWallet({ name: "Locked Wallet", id: "locked", connectDelayMs: Infinity, ...options });
}

/** A user who declines every request, with EIP-1193 code `4001`. */
export function rejectingWallet(options: MockWalletOptions = {}): MockWallet {
  return mockWallet({
    name: "Rejecting Wallet",
    id: "rejecting",
    failOnConnect: rpcError(4001, "User rejected the request."),
    ...options,
  });
}

/** A wallet that connects on a chain no app configures. */
export function wrongChainWallet(options: MockWalletOptions = {}): MockWallet {
  return mockWallet({
    name: "Wrong Chain Wallet",
    id: "wrong-chain",
    chainId: 999_999,
    ...options,
  });
}

/** A wallet with EIP-5792 capabilities under the all-chain `"0x0"` key and for mainnet alone. */
export function eip5792Wallet(options: MockWalletOptions = {}): MockWallet {
  return mockWallet({
    name: "EIP-5792 Wallet",
    id: "eip-5792",
    eip5792Capabilities: {
      "0x0": { atomic: { status: "supported" } },
      "0x1": { paymasterService: { supported: true } },
    },
    ...options,
  });
}

/**
 * An extension that injects slowly: nothing hears its EIP-6963 announcement until `announceAfterMs`
 * from now. `wagmi` discovers it by itself, so leave it out of `connectors`. Needs a `window`.
 *
 * Call `uninstall()` when the test ends, or later tests that share the `window` discover it too.
 */
export function delayedDiscoveryWallet(
  options: MockWalletOptions & { announceAfterMs?: number } = {},
): MockWallet & { uninstall(): void } {
  const { announceAfterMs = 500, ...rest } = options;
  const wallet = mockWallet({ name: "Delayed Wallet", rdns: "org.cropskit.delayed", ...rest });
  let stopAnnouncing: (() => void) | undefined;
  const timer = setTimeout(() => (stopAnnouncing = wallet.announce()), announceAfterMs);
  return Object.assign(wallet, {
    uninstall() {
      clearTimeout(timer);
      stopAnnouncing?.();
    },
  });
}
