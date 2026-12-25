import {
  delayedDiscoveryWallet,
  hungAuthorizedWallet,
  lockedWallet,
  rejectingWallet,
  wrongChainWallet,
} from "@cropskit/testing";
import { sandboxConfig } from "./config";
import { icon } from "./demo-wallets";
import { hearOnly } from "./hear-only";
import type { SandboxApp } from "./sandbox";

/** How long a scripted user takes to answer. Long enough to see that the wallet was asked. */
export const ANSWER_MS = 900;

export const answerLater = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ANSWER_MS));

/** An app for each Hostile Wallet that can stop a connection, with that wallet alone. */
export const HOSTILE_APPS = {
  hung: () => ({
    config: sandboxConfig({ connectors: [hungAuthorizedWallet()], recent: "hung" }),
  }),
  locked: () => ({ config: sandboxConfig({ connectors: [lockedWallet()] }) }),
  rejecting: () => ({
    config: sandboxConfig({ connectors: [rejectingWallet({ connectDelayMs: ANSWER_MS })] }),
  }),
  wrongChain: () => ({
    config: sandboxConfig({
      connectors: [wrongChainWallet({ connectDelayMs: ANSWER_MS, onSwitchChain: answerLater })],
    }),
  }),
  delayed() {
    const late = delayedDiscoveryWallet({
      announceAfterMs: 1_500,
      connectDelayMs: ANSWER_MS,
      icon: icon("#3d33b8", "M16 6a10 10 0 1 0 .1 0M16 10v6l4 3"),
    });
    const stopFilter = hearOnly([late.provider]);
    return {
      config: sandboxConfig({ discovers: true }),
      dispose() {
        late.uninstall();
        stopFilter();
      },
    };
  },
} satisfies Record<string, () => SandboxApp>;

export type HostileId = keyof typeof HOSTILE_APPS;

export const HOSTILE_NAMES: Record<HostileId, { name: string }> = {
  hung: { name: "Hung" },
  locked: { name: "Locked" },
  rejecting: { name: "Rejecting" },
  wrongChain: { name: "Wrong chain" },
  delayed: { name: "Delayed" },
};
