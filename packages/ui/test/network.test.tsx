import { mockWallet, wrongChainWallet } from "@cropskit/testing";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { connect } from "wagmi/actions";
import { base, mainnet } from "wagmi/chains";
import {
  ALICE_SHORT,
  dialog,
  expectAccessible,
  expectTouchable,
  render,
  settled,
  slot,
} from "./app.tsx";

beforeEach(() => page.viewport(1024, 768));

const button = (name: string | RegExp) => page.getByRole("button", { name });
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

/** A form that needs Ethereum, in an app with the wallet connected. */
async function sendForm(connector: ReturnType<typeof mockWallet>) {
  const app = render(
    <main>
      <ConnectButton />
      <NetworkSwitcher chainId={mainnet.id} />
      <label>
        Amount <input name="amount" />
      </label>
    </main>,
    [connector],
  );
  await expect.poll(() => app.config.state.status).toBe("disconnected");
  const [only] = app.config.connectors;
  if (!only) throw new Error("No connector");
  await connect(app.config, { connector: only });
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

  test("stops waiting when the user cancels, and still follows the wallet", async () => {
    const wallet = walletOnBase();
    await sendForm(wallet.connector);
    await button("Switch to Ethereum").click();
    await button("Cancel").click();
    await expect.element(button("Switch to Ethereum")).toBeVisible();
    wallet.approve();
    await expect.element(button(`${ALICE_SHORT} Ethereum`)).toBeVisible();
  });

  test("names no network that the app does not know", async () => {
    await sendForm(wrongChainWallet());
    await expect.element(page.getByText("You’re on an unsupported network")).toBeVisible();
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

  test("gets a user off an unsupported network", async () => {
    render(<ConnectButton />, [wrongChainWallet()]);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await button("Wrong Chain Wallet").click();
    await button(`${ALICE_SHORT} Wrong network`).click();
    await expectAccessible();
    await button("Wrong network. Switch network").click();
    await dialog.getByRole("button", { name: "Base" }).click();
    await expect.element(button("Base. Switch network")).toBeVisible();
  });
});
