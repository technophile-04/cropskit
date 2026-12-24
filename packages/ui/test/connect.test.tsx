import { wallet } from "@cropskit/core";
import { pairingConnector } from "@cropskit/core/pairing";
import { hungAuthorizedWallet, lockedWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
import { ConnectButton, ConnectModal } from "@cropskit/ui";
import { buildDeepLinkHref, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  ALICE_SHORT,
  connectButton,
  dialog,
  expectAccessible,
  expectTouchable,
  hasSlot,
  render,
  settled,
  slot,
} from "./app.tsx";
import { phone, pretendIphone } from "./phone.ts";
import { scan } from "./scan.ts";

beforeEach(() => page.viewport(1024, 768));

const row = (name: string) => page.getByRole("button", { name });

describe("the button", () => {
  test("holds its place while restoring, and never flashes Connect at a returning user", async () => {
    const extension = mockWallet({ isAuthorized: true });
    const labels = new Set<string>();
    const watch = new MutationObserver(() => {
      const button = document.querySelector("[data-slot=connect-button]");
      if (button) labels.add(button.getAttribute("data-state") ?? "");
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    onTestFinished(() => watch.disconnect());
    const { config } = render(<ConnectButton />, [extension]);
    await config.storage?.setItem("recentConnectorId", "mock");
    await expect
      .element(page.getByRole("button", { name: `${ALICE_SHORT} Ethereum` }))
      .toBeVisible();
    expect([...labels]).toEqual(["loading", "connected"]);
  });

  test("shows a quiet placeholder of the button's size until it knows", async () => {
    const { config } = render(<ConnectButton />, [hungAuthorizedWallet()]);
    await config.storage?.setItem("recentConnectorId", "hung");
    const placeholder = page.getByRole("button", { name: "Restoring wallet" });
    await expect.element(placeholder).toBeDisabled();
    await expect.element(placeholder).toHaveAttribute("aria-busy", "true");
    const { width, height } = slot("connect-button").getBoundingClientRect();
    expect(height).toBe(44);
    await expectAccessible();
    await expect.element(connectButton).toBeEnabled();
    expect(slot("connect-button").getBoundingClientRect()).toMatchObject({ width, height });
  });
});

describe("connecting", () => {
  test("takes two clicks, with the last-used wallet on top", async () => {
    const { config, connectedIds } = render(<ConnectButton />, [
      wallet(mockWallet({ id: "one", name: "Wallet One" }), { group: "installed" }),
      wallet(mockWallet({ id: "two", name: "Wallet Two" }), { group: "installed" }),
    ]);
    await connectButton.click();
    await config.storage?.setItem("recentConnectorId", "two");
    await expect.element(dialog).toHaveAccessibleName("Connect wallet");
    expect(slot("connect-modal").dataset).toMatchObject({ view: "picker", state: "idle" });
    expect(slot("wallet-group").dataset["group"]).toBe("installed");
    expect(slot("wallet-option").dataset["availability"]).toBe("installed");
    await expectAccessible();
    await row("Wallet One").click();
    await expect
      .element(page.getByRole("button", { name: `${ALICE_SHORT} Ethereum` }))
      .toBeVisible();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(connectedIds()).toEqual(["one"]);
    expect(slot("connect-button").dataset["state"]).toBe("connected");
  });

  test("marks the last-used wallet", async () => {
    const { config } = render(<ConnectButton />, [
      mockWallet({ id: "one", name: "Wallet One" }),
      mockWallet({ id: "two", name: "Wallet Two" }),
    ]);
    // Written before the button looks for it. The wallet no longer knows this site.
    await config.storage?.setItem("recentConnectorId", "two");
    await connectButton.click();
    await expect.element(row("Wallet Two Recent")).toBeVisible();
    expect(slot("wallet-option").textContent).toContain("Wallet Two");
  });

  test("works from any element, and by keyboard alone", async () => {
    const { connectedIds } = render(
      <ConnectModal>
        <button>Connect to vote</button>
      </ConnectModal>,
      [mockWallet()],
    );
    const trigger = page.getByRole("button", { name: "Connect to vote" });
    await expect.element(trigger).toBeVisible();
    await userEvent.keyboard("{Tab}{Enter}");
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog).toBeVisible();
    // The title has the focus, then the close button.
    await userEvent.keyboard("{Tab}{Tab}{Enter}");
    await expect.poll(connectedIds).toEqual(["mock"]);
  });

  test("tells a user who has no wallet where to get one", async () => {
    render(<ConnectButton />);
    await connectButton.click();
    await expect.element(page.getByText("No wallet found")).toBeVisible();
    expect(slot("connect-modal").dataset["view"]).toBe("empty");
    await expect
      .element(page.getByRole("link", { name: /Learn about wallets/ }))
      .toHaveAttribute("href", "https://ethereum.org/wallets/");
    await expectAccessible();
  });
});

describe("a wallet that is slow or says no", () => {
  test("gets a hint after four seconds, and can be cancelled", async () => {
    render(<ConnectButton />, [lockedWallet()]);
    await connectButton.click();
    await row("Locked Wallet").click();
    await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
    expect(slot("connect-modal").dataset).toMatchObject({ view: "pending", state: "pending" });
    await expectAccessible();
    await expect.element(page.getByText(/Still waiting\?/), { timeout: 6_000 }).toBeVisible();
    await row("Close").click();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(connectButton).toHaveFocus();
  });

  test("is explained in plain words, with one thing to do and one way back", async () => {
    render(<ConnectButton />, [rejectingWallet(), mockWallet()]);
    await connectButton.click();
    await row("Rejecting Wallet").click();
    await expect.element(dialog).toHaveAccessibleName("Connection declined");
    await expect.element(page.getByRole("alert")).toMatchTextContent(/You declined the request/);
    expect(slot("connect-modal").dataset).toMatchObject({
      view: "error",
      state: "failed",
      errorCode: "E_USER_REJECTED",
    });
    await expectAccessible();
    await row("Try again").click();
    await expect.element(dialog).toHaveAccessibleName("Connection declined");
    expect(document.querySelectorAll("[data-slot=view] button")).toHaveLength(1);
    await row("Back").click();
    await expect.element(dialog).toHaveAccessibleName("Connect wallet");
    expect(slot("connect-modal").dataset["errorCode"]).toBeUndefined();
    // Back where the user was.
    await expect.element(row("Rejecting Wallet")).toHaveFocus();
  });

  test("says what to do about anything else", async () => {
    const failOnConnect = Object.assign(new Error("0xdeadbeef internal"), { code: 4900 });
    render(<ConnectButton />, [mockWallet({ failOnConnect })]);
    await connectButton.click();
    await row("Mock Wallet").click();
    await expect.element(dialog).toHaveAccessibleName("Couldn’t connect");
    // The heading is loud enough.
    expect(getComputedStyle(slot("status")).fontWeight).toBe("400");
    await expect.element(page.getByRole("alert")).toMatchTextContent(/lost its connection/);
    await expect.element(page.getByRole("alert")).not.toMatchTextContent(/deadbeef/);
  });
});

/** Where an element is once everything stands still. */
async function place(name: string) {
  await settled();
  const { x, y, width, height } = slot(name).getBoundingClientRect();
  return { x, y, width, height };
}

describe("from asking to an answer", () => {
  test("the ring around the wallet closes when it says yes, and then the dialog leaves", async () => {
    render(<ConnectButton />, [mockWallet({ connectDelayMs: 300 })]);
    await connectButton.click();
    await row("Mock Wallet").click();
    await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
    const icon = slot("notice-icon");
    const ring = slot("progress");
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      const { outcome } = icon.dataset;
      if (outcome !== undefined && seen.length === 0)
        seen.push(
          outcome,
          String(icon.contains(ring)),
          slot("connect-modal").dataset["view"] ?? "",
        );
    });
    watch.observe(icon, { attributes: true });
    onTestFinished(() => watch.disconnect());
    await expect.element(dialog).not.toBeInTheDocument();
    // The very same icon and ring, or neither could move from one state to the next.
    expect(seen).toEqual(["connected", "true", "connected"]);
  });

  test("the same ring turns red when it says no", async () => {
    render(<ConnectButton />, [
      mockWallet({
        connectDelayMs: 100,
        failOnConnect: Object.assign(new Error("No"), { code: 4001 }),
      }),
    ]);
    await connectButton.click();
    await row("Mock Wallet").click();
    await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
    const icon = slot("notice-icon");
    await expect.element(dialog).toHaveAccessibleName("Connection declined");
    expect(slot("notice-icon")).toBe(icon);
    expect(icon.dataset["outcome"]).toBe("failed");
  });

  test("the title stays where it is when a way back appears", async () => {
    render(<ConnectButton />, [lockedWallet()]);
    await connectButton.click();
    await expect.element(dialog).toBeVisible();
    const before = await place("title");
    await row("Locked Wallet").click();
    await expect.element(row("Back")).toBeVisible();
    expect(await place("title")).toMatchObject({ x: before.x, width: before.width });
    const modal = await place("connect-modal");
    expect(before.x + before.width / 2).toBeCloseTo(modal.x + modal.width / 2, 0);
  });
});

describe("a wallet on a phone", () => {
  test("shows its code in a frame that has its final size from the start", async () => {
    let answer: ((uri: string) => void) | undefined;
    render(<ConnectButton />, [
      pairingConnector({
        name: "Slow relay",
        transport: {
          id: "slow",
          connect: ({ onUri }) =>
            new Promise(() => {
              answer = onUri;
            }),
        },
      }),
    ]);
    await connectButton.click();
    await page.getByRole("button", { name: /Scan QR code/ }).click();
    await expect.element(page.getByText("Preparing code…")).toBeVisible();
    await expect.element(row("Copy link")).toBeDisabled();
    await expect.element(page.getByText("Expires in –:––")).toBeVisible();
    await expectAccessible();
    const before = await place("connect-modal");
    answer?.(`wc:1@2?expiryTimestamp=${Math.floor(Date.now() / 1_000) + 300}&symKey=abc`);
    await expect.element(row("Copy link")).toBeEnabled();
    expect(await place("connect-modal")).toEqual(before);
  });

  test("says so when the browser refuses to copy the link", async () => {
    const refusal = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    onTestFinished(() => refusal.mockRestore());
    render(<ConnectButton />, [phone().connector]);
    await connectButton.click();
    await page.getByRole("button", { name: /Scan QR code/ }).click();
    await row("Copy link").click();
    await expect.element(row("Couldn’t copy")).toBeVisible();
    await expect.element(row("Copy link"), { timeout: 3_000 }).toBeVisible();
  });

  test("pairs with a code that a camera can read", async () => {
    const mobile = phone();
    const { connectedIds } = render(<ConnectButton />, [mobile.connector]);
    await connectButton.click();
    expect(mobile.count()).toBe(0);
    await page.getByRole("button", { name: /Scan QR code/ }).click();
    await expect.element(dialog).toHaveAccessibleName("Pair with your phone");
    await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await expect.element(page.getByRole("timer")).toMatchTextContent(/[45]:\d\d/);
    expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());
    await expectAccessible();
    document.documentElement.classList.add("dark");
    expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());

    mobile.approve();
    await expect.poll(connectedIds).toEqual(["walletConnect"]);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  test("leaves nothing behind when the user cancels, and starts afresh", async () => {
    const mobile = phone();
    render(<ConnectButton />, [mobile.connector]);
    for (const attempt of [1, 2]) {
      await connectButton.click();
      await page.getByRole("button", { name: /Scan QR code/ }).click();
      await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
      expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());
      expect(mobile.count()).toBe(attempt);
      await row("Close").click();
      // Closing plays with the code still there, not with an empty or different view.
      expect(slot("connect-modal").dataset["view"]).toBe("qr");
      await expect.element(dialog).not.toBeInTheDocument();
      expect(mobile.active()).toBe(0);
    }
  });

  test("offers a new code when the old one expired", async () => {
    const mobile = phone({ codeLastsMs: 1_500 });
    render(<ConnectButton />, [mobile.connector]);
    await connectButton.click();
    await page.getByRole("button", { name: /Scan QR code/ }).click();
    await expect.element(dialog, { timeout: 4_000 }).toHaveAccessibleName("Pairing code expired");
    expect(hasSlot("pairing-qr")).toBe(false);
    await expectAccessible();
    await row("Get a new code").click();
    await expect.element(dialog).toHaveAccessibleName("Pair with your phone");
    expect(mobile.count()).toBe(2);
  });

  test("opens from a real link that was ready before the tap", async () => {
    pretendIphone();
    await page.viewport(320, 640);
    const mobile = phone();
    render(<ConnectButton mobileWallets={[rainbow, metaMask, rabby]} />, [mobile.connector]);
    expect(mobile.count()).toBe(0);
    await connectButton.click();
    const link = page.getByRole("link", { name: "Rainbow" });
    // The catalog's own function decides what the address is.
    await expect
      .element(link)
      .toHaveAttribute("href", buildDeepLinkHref(rainbow, mobile.uri(), "ios") ?? "");
    expect(slot("mobile-link").dataset["availability"]).toBe("available");
    await expectAccessible();
    await expectTouchable();

    // Stay on the page, as a phone without the app does.
    document.addEventListener("click", (event) => event.preventDefault(), { once: true });
    await link.click();
    await expect.element(dialog).toHaveAccessibleName("Continue in Rainbow");
    await expectAccessible();
    await expect.element(dialog, { timeout: 4_000 }).toHaveAccessibleName("Didn’t open?");
    await expect
      .element(page.getByRole("link", { name: /Install Rainbow/ }))
      .toHaveAttribute("href", "https://apps.apple.com/app/id1457119021");
    await expectAccessible();
    await expectTouchable();
    await row("Show QR code").click();
    expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());
    expect(mobile.count()).toBe(1);
    await expectTouchable();
  });
});

describe("the dialog on a small screen", () => {
  test("is a sheet at the bottom that fits 320 px", async () => {
    await page.viewport(320, 640);
    render(<ConnectButton />, [
      wallet(mockWallet({ name: "A Wallet With A Very Long Name Indeed" }), { group: "installed" }),
      wallet(mockWallet({ id: "passkey", name: "Passkey" }), { group: "social" }),
      wallet(mockWallet({ id: "mail", name: "Email" }), { group: "social" }),
      phone().connector,
    ]);
    await connectButton.click();
    await expect.element(dialog).toBeVisible();
    await settled();
    expect(slot("connect-modal").getBoundingClientRect()).toMatchObject({
      left: 0,
      right: 320,
      bottom: 640,
    });
    await expectTouchable();
    await expectAccessible();
  });

  test("scrolls instead of clipping on its side at 200% zoom", async () => {
    // A 740 x 360 phone on its side, zoomed in twice.
    await page.viewport(370, 180);
    render(<ConnectButton />, [mockWallet(), lockedWallet(), rejectingWallet(), phone().connector]);
    await connectButton.click();
    await expect.element(dialog).toBeVisible();
    await expectTouchable();
    const { top } = slot("connect-modal").getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    slot("onboarding").scrollIntoView();
    const { bottom } = slot("onboarding").getBoundingClientRect();
    expect(bottom).toBeLessThanOrEqual(181);
  });
});
