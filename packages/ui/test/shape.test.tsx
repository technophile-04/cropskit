import { CropsKitError, getWalletMeta } from "@cropskit/core";
import type { ConnectDialog, ConnectView, MobileLink } from "@cropskit/react";
import { mockChain, mockPairingWallet, mockWallet, wrongChainWallet } from "@cropskit/testing";
import { AccountPanel, ConnectButton, ConnectPanel, NetworkSwitcher } from "@cropskit/ui";
import { rainbow } from "@cropskit/walletconnect/catalog";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, onTestFinished, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { useConnectors } from "wagmi";
import { connect } from "wagmi/actions";
import { mainnet } from "wagmi/chains";
import { hasSlot, render, settled, slot } from "./app.tsx";
import { scan } from "./scan.ts";

beforeEach(() => page.viewport(1024, 768));

const ICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
const CODE = `wc:${"7f6e504b".repeat(8)}@2?relay-protocol=irn&symKey=${"587d5484ce2a2a6e".repeat(4)}`;

const none = (): void => undefined;
const showing = (view: ConnectView): ConnectDialog => ({
  isOpen: true,
  view,
  setOpen: none,
  browse: none,
  prepareLinks: none,
  choose: none,
  follow: none,
  showCode: none,
  retry: none,
  back: none,
});

/** Every screen of the kit that a user without a wallet can see, next to each other. */
function EveryScreen(): ReactNode {
  const [connector] = useConnectors();
  if (!connector) return null;
  const link: MobileLink = { wallet: rainbow, href: "https://a.example", installUrl: ICON };
  const option = { connector, meta: getWalletMeta(connector), isRecent: true };
  const groups = [{ group: "mobile", wallets: [option] }];
  const pending = { name: "pending", connector, delayed: true } as const;
  const qr = { name: "qr", connector, uri: CODE, expiresAt: Date.now() + 60_000 } as const;
  const views: ConnectView[] = [
    ...(["idle", "pending", "ready", "failed"] as const).map((linksStatus) => ({
      name: "picker" as const,
      groups,
      links: [link],
      linksStatus,
    })),
    { name: "picker", groups, links: [], linksStatus: "idle" },
    { name: "empty" },
    pending,
    { ...qr, uri: undefined },
    qr,
    { name: "handoff", link },
    { name: "fallback", link },
    { name: "expired", connector },
    { name: "error", connector, error: new CropsKitError("E_USER_REJECTED") },
    { name: "error", connector, error: new CropsKitError("E_WALLET_LOCKED") },
    { name: "connected", from: pending },
    { name: "connected", from: qr },
  ];
  return views.map((view, at) => (
    // oxlint-disable-next-line react/no-array-index-key -- the list never changes.
    <ConnectPanel key={at} dialog={showing(view)} onClose={none} />
  ));
}

function radius(value: string): void {
  document.documentElement.style.setProperty("--cropskit-radius", value);
  onTestFinished(() => void document.documentElement.style.removeProperty("--cropskit-radius"));
}

/** Whatever the kit draws with a corner that is not square. */
function roundOnes(): string[] {
  const found = new Set<string>();
  for (const element of document.querySelectorAll("[data-cropskit], [data-cropskit] *"))
    for (const part of ["", "::before", "::after"]) {
      const style = getComputedStyle(element, part || null);
      const { slot: name = element.tagName } =
        element.closest<HTMLElement>("[data-slot]")?.dataset ?? {};
      if (style.borderRadius !== "0px") found.add(`${name}${part}: ${style.borderRadius}`);
      // The marks of networks are somebody else's art.
      const isOurs = element.matches('[data-slot="progress"] rect, [data-slot="qr-modules"] rect');
      if (part === "" && isOurs && style.rx !== "0px") found.add(`${name}: rx ${style.rx}`);
    }
  return [...found];
}

const button = (name: string | RegExp) => page.getByRole("button", { name });

describe("without a radius", () => {
  test("no screen of the connection has a round corner", async () => {
    radius("0px");
    render(<EveryScreen />, [mockWallet({ icon: ICON })]);
    await expect.poll(() => hasSlot("qr-modules")).toBe(true);
    for (const name of ["qr-skeleton", "progress", "qr-badge", "recent", "empty", "mobile-links"])
      expect(hasSlot(name), name).toBe(true);
    expect(roundOnes()).toEqual([]);
  });

  test.each([
    ["on a network of the app", mockWallet()],
    ["on another network", wrongChainWallet()],
  ])("no screen of the account has one either, %s", async (_, connector) => {
    radius("0px");
    // An RPC that never answers, so that the balance stays on its way.
    const { config } = render(
      <>
        <ConnectButton ensAvatar={ICON} />
        <AccountPanel ensAvatar={ICON} showBalance onClose={none} />
        <NetworkSwitcher />
        <NetworkSwitcher chainId={mainnet.id} />
      </>,
      [connector],
      mockChain({ answers: { eth_getBalance: () => new Promise(none) } }),
    );
    await expect.poll(() => config.state.status).toBe("disconnected");
    expect(roundOnes()).toEqual([]);
    const [only] = config.connectors;
    if (!only) throw new Error("No connector");
    await connect(config, { connector: only });
    await expect.poll(() => hasSlot("account-panel")).toBe(true);
    expect(document.querySelector('[data-slot="avatar"] img')).not.toBeNull();
    expect(roundOnes()).toEqual([]);
    await button("Receive address").click();
    await expect.poll(() => hasSlot("receive-qr")).toBe(true);
    expect(roundOnes()).toEqual([]);
    await button("Back").click();
    await button(/Switch network$/).click();
    await expect.poll(() => hasSlot("network-button")).toBe(false);
    expect(roundOnes()).toEqual([]);
  });
});

test.each(["0px", "8px", "16px", "24px"])("a camera reads both codes at %s", async (value) => {
  radius(value);
  const mobile = mockPairingWallet();
  const { config } = render(
    <>
      <ConnectPanel />
      <AccountPanel />
    </>,
    [mobile],
  );
  await button(/Scan QR code/).click();
  await expect.poll(() => hasSlot("pairing-qr")).toBe(true);
  expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());
  mobile.approve();
  await button("Receive address").click();
  await expect.poll(() => hasSlot("receive-qr")).toBe(true);
  await settled();
  expect(await scan(slot("receive-qr"))).toBe(
    [...config.state.connections.values()][0]?.accounts[0],
  );
});
