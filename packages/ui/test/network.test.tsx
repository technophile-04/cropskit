import { mockWallet, type MockWallet, wrongChainWallet } from "@cropskit/testing";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { useState } from "react";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { connect } from "wagmi/actions";
import { base, mainnet } from "wagmi/chains";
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

beforeEach(() => page.viewport(1024, 768));

const button = (name: string | RegExp) => page.getByRole("button", { name });
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const declined = Object.assign(new Error("User rejected the request."), { code: 4001 });

/** A wallet on Base whose user answers requests to switch when the test says so. */
function walletOnBase() {
  const answers: { approve: () => void; decline: () => void }[] = [];
  const connector = mockWallet({
    chainId: base.id,
    onSwitchChain: () =>
      new Promise((resolve, reject) => {
        answers.push({ approve: resolve, decline: () => reject(declined) });
      }),
  });
  return {
    connector,
    asked: () => answers.length,
    approve: () => answers.at(-1)?.approve(),
    decline: () => answers.at(-1)?.decline(),
  };
}

/** A form that needs Ethereum, in an app with the first wallet connected. */
async function sendForm(...connectors: [MockWallet, ...MockWallet[]]) {
  const app = render(
    <main>
      <ConnectButton />
      <NetworkSwitcher chainId={mainnet.id} />
      <label>
        Amount <input name="amount" />
      </label>
    </main>,
    connectors,
  );
  await expect.poll(() => app.config.state.status).toBe("disconnected");
  const [first] = app.config.connectors;
  if (!first) throw new Error("No connector");
  await connect(app.config, { connector: first });
  const input = page.getByLabelText("Amount");
  await input.fill("0.025");
  const element = input.element();
  if (!(element instanceof HTMLInputElement)) throw new Error("No input");
  element.setSelectionRange(1, 3);
  return {
    app,
    /** The very same input, with the user's draft and selection. */
    expectUntouched: () => {
      expect(input.element()).toBe(element);
      expect([element.value, element.selectionStart, element.selectionEnd]).toEqual([
        "0.025",
        1,
        3,
      ]);
    },
  };
}

/** A page whose choice of network changes what the notice asks for. */
function Checkout() {
  const [chainId, setChainId] = useState<number>(mainnet.id);
  return (
    <>
      <NetworkSwitcher chainId={chainId} />
      <button onClick={() => setChainId(base.id)}>Pay on Base</button>
    </>
  );
}

/** How strongly a row of the network list shows. */
const opacityOf = (name: string): string =>
  getComputedStyle(dialog.getByRole("button", { name }).element()).opacity;

describe("a form on another network than the wallet", () => {
  test("keeps the user's draft while they decline, retry and switch", async () => {
    const wallet = walletOnBase();
    const { app, expectUntouched } = await sendForm(wallet.connector);
    await expect.element(page.getByText("You’re on Base")).toBeVisible();
    expect(slot("network-switcher").dataset).toMatchObject({
      state: "idle",
      networkStatus: "supported",
    });
    await expectAccessible();
    await expectTouchable();

    await button("Switch to Ethereum").click();
    await expect.element(page.getByText("Confirm in your wallet…")).toBeVisible();
    expect(slot("network-switcher").dataset).toMatchObject({
      state: "pending",
      networkStatus: "switching",
    });
    // The account stays within reach, and nothing claims a switch that has not happened.
    await expect.element(button(`${ALICE_SHORT} Base`)).toBeEnabled();
    expectUntouched();

    wallet.decline();
    await expect.element(page.getByRole("alert")).toMatchTextContent(/Switch declined/);
    await expect.element(page.getByRole("alert")).toMatchTextContent(/Still on Base/);
    expect(slot("network-switcher").dataset).toMatchObject({
      state: "failed",
      networkStatus: "failed",
      errorCode: "E_USER_REJECTED",
    });
    expect(app.connectedIds()).toEqual(["mock"]);
    await expectAccessible();

    await button("Try again").click();
    await expect.poll(wallet.asked).toBe(2);
    wallet.approve();
    await expect.element(button(`${ALICE_SHORT} Ethereum`)).toBeVisible();
    await expect.element(page.getByText("Connected to Ethereum")).toBeInTheDocument();
    await expect.element(page.getByText("You’re on Base")).not.toBeInTheDocument();
    // Tab goes on from here, instead of from the top of the page.
    expect(document.activeElement).toBe(slot("network-switcher"));
    expectUntouched();
  });

  test("folds away once the wallet has moved, instead of vanishing", async () => {
    const wallet = walletOnBase();
    await sendForm(wallet.connector);
    await settled();
    const notice = slot("network-switcher");
    const heights: number[] = [];
    const watch = new ResizeObserver(() => heights.push(notice.offsetHeight));
    watch.observe(notice);
    onTestFinished(() => watch.disconnect());
    await button("Switch to Ethereum").click();
    await expect.poll(wallet.asked).toBe(1);
    wallet.approve();
    await expect.poll(() => notice.dataset["notice"]).toBe("gone");
    const full = heights[0] ?? 0;
    expect(heights.some((height) => height > 2 && height < full - 2)).toBe(true);
  });

  test("stops waiting when the user cancels, and still follows the wallet", async () => {
    const wallet = walletOnBase();
    await sendForm(wallet.connector);
    await button("Switch to Ethereum").click();
    await button("Cancel").click();
    await expect.element(button("Switch to Ethereum")).toBeVisible();
    wallet.approve();
    await expect.element(button(`${ALICE_SHORT} Ethereum`)).toBeVisible();
  });

  test("gives up on a wallet that says nothing, and still follows it", async () => {
    const wallet = walletOnBase();
    const { expectUntouched } = await sendForm(wallet.connector);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    for (const asked of [1, 2]) {
      await button(asked === 1 ? "Switch to Ethereum" : "Try again").click();
      await expect.element(page.getByText("Confirm in your wallet…")).toBeVisible();
      await expect.poll(wallet.asked).toBe(asked);
      vi.advanceTimersByTime(5 * 60_000);
      await expect.element(page.getByRole("alert")).toMatchTextContent(/Couldn’t switch network/);
      expect(slot("network-switcher").dataset).toMatchObject({
        state: "failed",
        errorCode: "E_CONNECT_TIMEOUT",
      });
    }
    vi.useRealTimers();
    expectUntouched();
    wallet.approve();
    await expect.element(button(`${ALICE_SHORT} Ethereum`)).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    // The user moves back in the wallet, long after. That is no failure to switch.
    wallet.connector.emitChainChanged(base.id);
    await expect.element(page.getByText("You’re on Base")).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  });

  test("forgets what the last account said about a switch", async () => {
    const wallet = walletOnBase();
    const { expectUntouched } = await sendForm(wallet.connector);
    await button("Switch to Ethereum").click();
    await expect.poll(wallet.asked).toBe(1);
    wallet.decline();
    await expect.element(page.getByRole("alert")).toBeVisible();
    wallet.connector.emitAccountsChanged([BOB]);
    await expect.element(page.getByText("You’re on Base")).toBeVisible();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    expectUntouched();
  });

  test.each([
    ["another account", BOB, "0x7099…79C8"],
    ["the same account in another wallet", ALICE, ALICE_SHORT],
  ] as const)("leaves at once for %s on the right network", async (_, account, shown) => {
    const other = mockWallet({ id: "other", accounts: [account], chainId: mainnet.id });
    const { app } = await sendForm(walletOnBase().connector, other);
    await expect.element(page.getByText("You’re on Base")).toBeVisible();
    const claims: string[] = [];
    const watch = new MutationObserver(() => {
      if (document.body.textContent.includes("Connected to")) claims.push("Connected to");
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    onTestFinished(() => watch.disconnect());
    const second = app.config.connectors.find(({ id }) => id === "other");
    if (!second) throw new Error("No connector");
    await connect(app.config, { connector: second });
    await expect.element(button(`${shown} Ethereum`)).toBeVisible();
    expect(hasSlot("network-switcher")).toBe(false);
    // Nobody switched, so nothing says so on its way out.
    expect(claims).toEqual([]);
  });

  test.each(["pending", "failed"])(
    "forgets a %s switch once the page needs another network",
    async (before) => {
      const answers: ((error: Error) => void)[] = [];
      const connector = wrongChainWallet({
        onSwitchChain: () => new Promise((_, reject) => void answers.push(reject)),
      });
      const app = render(<Checkout />, [connector]);
      await expect.poll(() => app.config.state.status).toBe("disconnected");
      const [only] = app.config.connectors;
      if (!only) throw new Error("No connector");
      await connect(app.config, { connector: only });
      await button("Switch to Ethereum").click();
      await expect.poll(() => answers.length).toBe(1);
      if (before === "failed") answers[0]?.(declined);
      await expect.poll(() => slot("network-switcher").dataset["state"]).toBe(before);

      await button("Pay on Base").click();
      await expect.element(button("Switch to Base")).toBeVisible();
      expect(slot("network-switcher").dataset["state"]).toBe("idle");
      expect(page.getByRole("alert").elements()).toEqual([]);
    },
  );

  test("names no network that the app does not know", async () => {
    await sendForm(wrongChainWallet());
    await expect.element(page.getByText("Unsupported network", { exact: true })).toBeVisible();
    expect(slot("network-switcher").dataset["networkStatus"]).toBe("unsupported");
    await expectAccessible();
  });
});

describe("the network list in the account", () => {
  test("opens from the badge on the avatar, and leaves the form alone", async () => {
    const wallet = walletOnBase();
    const { expectUntouched } = await sendForm(wallet.connector);
    await button(`${ALICE_SHORT} Base`).click();
    await button("Base. Switch network").click();
    await expect.element(dialog).toHaveAccessibleName("Switch network");
    expect(slot("account-popover").dataset["view"]).toBe("network");
    await expect
      .element(dialog.getByRole("button", { name: "Base", exact: false }))
      .toHaveAttribute("aria-current", "true");
    await expectAccessible();
    await expectTouchable();
    await dialog.getByRole("button", { name: "Ethereum" }).click();
    await expect.element(dialog.getByText("Confirm in your wallet…")).toBeVisible();
    wallet.decline();
    await expect.element(page.getByRole("alert")).toMatchTextContent(/Switch declined/);
    await expectAccessible();
    await dialog.getByRole("button", { name: "Ethereum" }).click();
    await expect.poll(wallet.asked).toBe(2);
    wallet.approve();
    // Done, so back to the account.
    await expect.element(dialog).toHaveAccessibleName("Account");
    await expect.element(button("Ethereum. Switch network")).toBeVisible();
    await settled();
    expectUntouched();
  });

  test("shows a network's own mark whole, square ones included", async () => {
    await sendForm(walletOnBase().connector);
    await button(`${ALICE_SHORT} Base`).click();
    const mark = slot("chain-logo");
    expect(mark.querySelector("svg")).not.toBeNull();
    expect(getComputedStyle(mark).borderRadius).toBe("0px");
  });

  test("sends the wallet one request at a time, however often the user clicks", async () => {
    const wallet = walletOnBase();
    await sendForm(wallet.connector);
    await button(`${ALICE_SHORT} Base`).click();
    await button("Base. Switch network").click();
    const row = dialog.getByRole("button", { name: "Ethereum" });
    await row.click();
    await expect.element(row).toHaveAttribute("aria-disabled", "true");
    // As a user would: the row is in reach, and says that it does nothing now.
    for (const name of ["Ethereum", "Base"])
      dialog
        .getByRole("button", { name })
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(wallet.asked()).toBe(1);
    await settled();
    expect([opacityOf("Ethereum"), opacityOf("Base")]).toEqual(["1", "0.45"]);
    await expectAccessible();
    wallet.decline();
    await row.click();
    await expect.poll(wallet.asked).toBe(2);
  });

  test("gets a user off an unsupported network", async () => {
    render(<ConnectButton />, [wrongChainWallet()]);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await button("Wrong Chain Wallet").click();
    await button(`${ALICE_SHORT} Unsupported network`).click();
    await expectAccessible();
    await button("Unsupported network. Switch network").click();
    await dialog.getByRole("button", { name: "Base" }).click();
    await expect.element(button("Base. Switch network")).toBeVisible();
  });
});
