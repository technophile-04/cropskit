import { eip5792Wallet, mockWallet } from "@cropskit/testing";
import { sandboxConfig } from "@/lib/sandbox/config";
import { HOSTILE_APPS } from "@/lib/sandbox/hostile-apps";
import type { SandboxApp } from "@/lib/sandbox/sandbox";
import type { ScenarioId } from "./scenarios";

/** The hands of the run. Each step waits until the page has what it needs. */
export type Pilot = {
  click: (selector: string) => Promise<void>;
  see: (selector: string, text?: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
};

export type Setup = SandboxApp & {
  /** What a user would do. */
  play: (pilot: Pilot) => Promise<void>;
};

const PANEL = '[data-slot="connect-panel"]';
const ACCOUNT = '[data-slot="account-panel"]';
const WALLET = `${PANEL} [data-slot="wallet-option"]`;

/** What the kit asks when a wallet is slow. */
export const STILL_WAITING = "Still waiting?";

/** Time for a visitor to read a screen before the next click. */
const READ_MS = 900;

/** Picks the only wallet, once a visitor could have read the list. */
async function choose({ see, sleep, click }: Pilot): Promise<void> {
  await see(WALLET);
  await sleep(READ_MS);
  await click(WALLET);
}

export const SETUPS: Record<ScenarioId, () => Setup> = {
  hung: () => ({ ...HOSTILE_APPS.hung(), play: choose }),
  locked: () => ({
    ...HOSTILE_APPS.locked(),
    async play(pilot) {
      const { click, see, sleep } = pilot;
      await choose(pilot);
      await see(`${PANEL} [data-slot="status"]`, STILL_WAITING);
      await sleep(1.5 * READ_MS);
      await click(`${PANEL} [data-slot="back"]`);
    },
  }),
  rejecting: () => ({
    ...HOSTILE_APPS.rejecting(),
    async play(pilot) {
      const { click, see, sleep } = pilot;
      await choose(pilot);
      await see(`${PANEL} [data-slot="retry"]`);
      await sleep(1.5 * READ_MS);
      await click(`${PANEL} [data-slot="retry"]`);
      await see(`${PANEL} [data-slot="retry"]`);
    },
  }),
  wrongChain: () => ({
    ...HOSTILE_APPS.wrongChain(),
    async play(pilot) {
      const { click, sleep, see } = pilot;
      await choose(pilot);
      await see('[data-slot="network-switcher"] [data-slot="switch"]');
      await sleep(2 * READ_MS);
      await click('[data-slot="network-switcher"] [data-slot="switch"]');
      await see('[data-slot="connect-button"][data-state="connected"]');
    },
  }),
  delayed: () => ({ ...HOSTILE_APPS.delayed(), play: choose }),
  capabilities: () => ({
    config: sandboxConfig({ connectors: [eip5792Wallet({ connectDelayMs: READ_MS })] }),
    async play(pilot) {
      await choose(pilot);
      await pilot.see("[data-abilities]");
    },
  }),
  ghost: () => ({
    config: sandboxConfig({
      connectors: ["First", "Second", "Third"].map((name) =>
        mockWallet({ id: name, name: `${name} Wallet`, isAuthorized: true }),
      ),
      recent: "Second",
    }),
    async play({ click, see, sleep }) {
      await see(`${ACCOUNT} [data-slot="disconnect"]`);
      await sleep(2 * READ_MS);
      await click(`${ACCOUNT} [data-slot="disconnect"]`);
    },
  }),
};
