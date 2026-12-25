import { mockWallet, wrongChainWallet } from "@cropskit/testing";
import { AccountPanel } from "@cropskit/ui";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { CreateConnectorFn } from "wagmi";
import {
  ALICE,
  ALICE_SHORT,
  dialog,
  expectAccessible,
  expectTouchable,
  hasSlot,
  render,
  settled,
  slot,
} from "./app.tsx";
import { ens } from "./ens.ts";
import { scan } from "./scan.ts";

beforeEach(() => page.viewport(1024, 768));

const button = (name: string | RegExp) => page.getByRole("button", { name });
const panel = (name: string) => page.getByRole("region", { name });

type Rpc = Parameters<typeof render>[2];

async function connected(ui: ReactNode, connector: CreateConnectorFn = mockWallet(), rpc?: Rpc) {
  const app = render(ui, [connector], rpc);
  await expect.poll(() => app.config.state.status).toBe("disconnected");
  expect(hasSlot("account-panel")).toBe(false);
  const [only] = app.config.connectors;
  if (!only) throw new Error("No connector");
  const { connect } = await import("wagmi/actions");
  await connect(app.config, { connector: only });
  return app;
}

describe("the account panel", () => {
  test("shows who is connected in the page, and is gone once they leave", async () => {
    const written: string[] = [];
    const spy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockImplementation(async (text) => void written.push(text));
    onTestFinished(() => spy.mockRestore());
    const names = ens({ claims: "alice.eth", owner: ALICE });
    const { connectedIds } = await connected(
      <AccountPanel resolveEns showBalance className="settings" />,
      undefined,
      async (request) =>
        request.method === "eth_getBalance" ? "0x14d1120d7b160000" : names(request),
    );
    await expect.element(panel("Account")).toBeVisible();
    await expect.element(page.getByText("alice.eth")).toBeVisible();
    await expect.element(page.getByText("1.5 ETH")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "View on explorer" }))
      .toHaveAttribute("href", `https://etherscan.io/address/${ALICE}`);
    expect(slot("account-panel").classList.contains("settings")).toBe(true);
    expect(dialog.query()).toBeNull();
    expect(hasSlot("backdrop") || hasSlot("close")).toBe(false);
    expect(document.activeElement).toBe(document.body);
    await expectAccessible();
    await expectTouchable();
    await button(/^Copy address/).click();
    await expect.poll(() => written).toEqual([ALICE]);
    await button("Disconnect").click();
    await expect.poll(() => hasSlot("account-panel")).toBe(false);
    expect(connectedIds()).toEqual([]);
  });

  test("has the same views, and brings the focus back to where the user was", async () => {
    await connected(<AccountPanel />);
    await button("Receive address").click();
    await expect.element(page.getByRole("heading", { name: "Receive" })).toHaveFocus();
    expect(slot("account-panel").dataset["view"]).toBe("receive");
    expect(await scan(slot("receive-qr"))).toBe(ALICE);
    await expectAccessible();
    await button("Back").click();
    await expect.element(button("Receive address")).toHaveFocus();
    await button("Ethereum. Switch network").click();
    await expect.element(panel("Switch network")).toBeVisible();
    await button("Base").click();
    await expect.element(button("Base. Switch network")).toBeVisible();
    await expect.element(panel("Account")).toBeVisible();
  });

  test("starts over with the next account after a disconnect", async () => {
    const { config } = await connected(<AccountPanel />);
    await button("Receive address").click();
    await expect.element(panel("Receive")).toBeVisible();
    const { connect, disconnect } = await import("wagmi/actions");
    await disconnect(config);
    await expect.poll(() => hasSlot("account-panel")).toBe(false);
    const [only] = config.connectors;
    if (!only) throw new Error("No connector");
    await connect(config, { connector: only });
    await expect.element(panel("Account")).toBeVisible();
  });

  test("leads off an unsupported network", async () => {
    await connected(<AccountPanel />, wrongChainWallet());
    await button("Unsupported network · Switch").click();
    await button("Ethereum").click();
    await expect.element(button("Ethereum. Switch network")).toBeVisible();
  });

  test("selects the address for the user when the browser refuses to copy", async () => {
    const spy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    onTestFinished(() => spy.mockRestore());
    await connected(<AccountPanel />);
    await button(/^Copy address/).click();
    await expect.element(panel("Receive")).toBeVisible();
    await expect.poll(() => String(getSelection())).toBe(ALICE);
  });

  test("has room for the app's own actions, which can close it", async () => {
    const onClose = vi.fn();
    await connected(
      <AccountPanel
        ensName="atg.eth"
        onClose={onClose}
        accountActions={(close) => (
          <button type="button" onClick={close}>
            Contact support
          </button>
        )}
      />,
    );
    await expect.element(page.getByText("atg.eth")).toBeVisible();
    await button("Contact support").click();
    expect(onClose).toHaveBeenCalledTimes(1);
    await button("Close").click();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("fits a narrow column, at any width of the page", async () => {
    await page.viewport(320, 640);
    await connected(
      <AccountPanel showBalance ensName="a-rather-long-name-for-a-small-screen.eth" />,
    );
    await expect.element(panel("Account")).toBeVisible();
    await settled();
    // Not a sheet: it stays where the page has it.
    expect(getComputedStyle(slot("account-panel")).position).toBe("static");
    expect(slot("account-panel").textContent).toContain(ALICE_SHORT);
    await expectTouchable();
    await expectAccessible();
    await userEvent.tab();
    expect(slot("account-panel").contains(document.activeElement)).toBe(true);
  });
});
