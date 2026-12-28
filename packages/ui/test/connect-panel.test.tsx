import { wallet } from "@cropskit/core";
import { type ConnectDialog, type MobileWallet, useConnectDialog } from "@cropskit/react";
import {
  delayedDiscoveryWallet,
  hungAuthorizedWallet,
  lockedWallet,
  mockPairingWallet,
  mockWallet,
  rejectingWallet,
} from "@cropskit/testing";
import {
  ConnectButton,
  type ConnectModalProps,
  ConnectPanel,
  type ConnectPanelProps,
} from "@cropskit/ui";
import { metaMask, rainbow } from "@cropskit/walletconnect/catalog";
import { type ReactNode, useState } from "react";
import {
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  onTestFinished,
  test,
  vi,
} from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import {
  dialog,
  expectAccessible,
  expectTouchable,
  hasSlot,
  render,
  settled,
  slot,
} from "./app.tsx";
import { pretendIphone } from "./phone.ts";
import { scan } from "./scan.ts";

beforeEach(() => page.viewport(1024, 768));

const row = (name: string | RegExp) => page.getByRole("button", { name });
const panel = (name: string) => page.getByRole("region", { name });

/** Notes each title that the panel ever has. */
function titles(): string[] {
  const seen: string[] = [];
  const watch = new MutationObserver(() => {
    const title = document.querySelector('[data-slot="title"]')?.textContent;
    if (title && title !== seen.at(-1)) seen.push(title);
  });
  watch.observe(document.body, { subtree: true, childList: true, characterData: true });
  onTestFinished(() => watch.disconnect());
  return seen;
}

/** An app that holds the state of the panel, and has a shortcut of its own. */
function Login({ mobileWallets }: Pick<ConnectModalProps, "mobileWallets">): ReactNode {
  const connect = useConnectDialog({ mobileWallets });
  return (
    <>
      <button
        type="button"
        onClick={() => {
          const group = connect.view.name === "picker" ? connect.view.groups[0] : undefined;
          const [option] = group?.wallets ?? [];
          if (option) connect.choose(option.connector);
        }}
      >
        Use my phone
      </button>
      <output>{connect.view.name}</output>
      <ConnectPanel dialog={connect} />
    </>
  );
}

describe("the connect panel", () => {
  test("is part of the page: no backdrop, no dialog, and the rest of the page keeps working", async () => {
    const seen = titles();
    render(
      <>
        <input aria-label="Email" />
        <ConnectPanel className="login" />
        <button type="button">Help</button>
      </>,
      [mockWallet()],
    );
    await expect.element(row("Mock Wallet")).toBeVisible();
    // From the first frame on, it never says that there is no wallet.
    expect(seen).toEqual(["Connect wallet"]);
    expect(dialog.query()).toBeNull();
    expect(hasSlot("backdrop")).toBe(false);
    expect(hasSlot("close")).toBe(false);
    expect(document.documentElement.style.overflow + document.body.style.overflow).toBe("");
    expect(slot("connect-panel").classList.contains("login")).toBe(true);
    expect(slot("connect-panel").dataset).toMatchObject({ view: "picker", state: "idle" });
    expect(getComputedStyle(slot("connect-panel")).position).toBe("static");
    // It leaves the focus where the page had it, and lets go of it on both sides.
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard("{Tab}");
    await expect.element(page.getByLabelText("Email")).toHaveFocus();
    await userEvent.keyboard("{Tab}");
    await expect.element(row("Mock Wallet")).toHaveFocus();
    await userEvent.keyboard("{Tab}{Tab}");
    await expect.element(row("Help")).toHaveFocus();
    await expectAccessible();
    await expectTouchable();
  });

  test("goes from the picker to a slow wallet, a declined one, and one that connects", async () => {
    const { connectedIds } = render(<ConnectPanel />, [
      lockedWallet(),
      rejectingWallet(),
      mockWallet({ connectDelayMs: 200 }),
    ]);
    await row("Locked Wallet").click();
    await expect.element(panel("Waiting for approval…")).toBeVisible();
    // A keyboard or a screen reader goes on from the title, as in the dialog.
    await expect
      .element(page.getByRole("heading", { name: "Waiting for approval…" }))
      .toHaveFocus();
    await expect.element(page.getByText(/Still waiting\?/), { timeout: 6_000 }).toBeVisible();
    await row("Back").click();
    await expect.element(row("Locked Wallet")).toHaveFocus();
    await row("Rejecting Wallet").click();
    await expect.element(panel("Connection declined")).toBeVisible();
    expect(slot("connect-panel").dataset).toMatchObject({
      view: "error",
      state: "failed",
      errorCode: "E_USER_REJECTED",
    });
    await expectAccessible();
    await row("Try again").click();
    await expect.element(panel("Connection declined")).toBeVisible();
    await row("Back").click();
    await row("Mock Wallet").click();
    await expect.element(panel("Connected")).toBeVisible();
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
    expect(connectedIds()).toEqual(["mock"]);
  });

  test("pairs with a phone, and starts over once the user disconnects", async () => {
    const mobile = mockPairingWallet();
    const { config } = render(<ConnectPanel />, [mobile]);
    await expect.element(row(/Scan QR code/)).toBeVisible();
    expect(mobile.count()).toBe(0);
    await row(/Scan QR code/).click();
    await expect.element(panel("Pair with your phone")).toBeVisible();
    await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    expect(await scan(slot("pairing-qr"))).toBe(mobile.uri());
    await expectAccessible();
    mobile.approve();
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
    const { disconnect } = await import("wagmi/actions");
    await disconnect(config);
    await expect.element(panel("Connect wallet")).toBeVisible();
    await expect.element(row(/Scan QR code/)).toBeVisible();
  });

  test("has a way out only if the app gives it one, which calls off what is under way", async () => {
    const mobile = mockPairingWallet();
    const onClose = vi.fn();
    function Drawer(): ReactNode {
      const [isOpen, setIsOpen] = useState(true);
      if (!isOpen) return null;
      return (
        <ConnectPanel
          onClose={() => {
            onClose();
            setIsOpen(false);
          }}
        />
      );
    }
    render(<Drawer />, [mobile]);
    await row(/Scan QR code/).click();
    await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await expectTouchable();
    await row("Close").click();
    expect(onClose).toHaveBeenCalledOnce();
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
    await expect.poll(() => mobile.active()).toBe(0);
  });

  test("shows a dialog state that the app holds", async () => {
    const mobile = mockPairingWallet();
    render(<Login />, [mobile]);
    await expect.element(row(/Scan QR code/)).toBeVisible();
    await row("Use my phone").click();
    await expect.element(panel("Pair with your phone")).toBeVisible();
    await expect.element(page.getByRole("status").getByText("qr")).toBeVisible();
    await row("Back").click();
    await expect.element(row(/Scan QR code/)).toBeVisible();
  });

  test("takes the wallets for a phone itself, or a dialog that has them, and not both", () => {
    type Wallets = readonly MobileWallet[];
    expectTypeOf<{ mobileWallets: Wallets }>().toExtend<ConnectPanelProps>();
    expectTypeOf<{ dialog: ConnectDialog }>().toExtend<ConnectPanelProps>();
    type Both = { dialog: ConnectDialog; mobileWallets: Wallets };
    expectTypeOf<Both>().not.toExtend<ConnectPanelProps>();
  });

  test("does not take the focus when a wallet turns up by itself", async () => {
    const late = delayedDiscoveryWallet({ announceAfterMs: 400 });
    onTestFinished(() => late.uninstall());
    render(<ConnectPanel />);
    await expect.element(panel("No wallet found")).toBeVisible();
    await expect.element(row("Delayed Wallet")).toBeVisible();
    await settled();
    expect(document.activeElement).toBe(document.body);
  });

  test("holds its place while the last session is restored", async () => {
    const seen = titles();
    const { config } = render(<ConnectPanel />, [hungAuthorizedWallet()]);
    await config.storage?.setItem("recentConnectorId", "hung");
    await expect.poll(() => hasSlot("skeleton")).toBe(true);
    expect(slot("connect-panel").dataset["view"]).toBe("loading");
    await expectAccessible();
    await expect.element(row("Hung Wallet Recent"), { timeout: 5_000 }).toBeVisible();
    expect(seen).toEqual(["Connect wallet"]);
  });

  test("stays usable while a wallet shows a window of its own", async () => {
    const { connectedIds } = render(<ConnectPanel />, [
      wallet(lockedWallet({ id: "email", name: "Email" }), { presents: "external" }),
      mockWallet(),
    ]);
    await row("Email").click();
    await settled();
    await expect.element(row("Mock Wallet")).toBeVisible();
    await row("Mock Wallet").click();
    await expect.poll(connectedIds).toEqual(["mock"]);
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
  });

  test.for([
    { name: "of its own", ui: <ConnectPanel mobileWallets={[rainbow, metaMask]} /> },
    { name: "that the app holds", ui: <Login mobileWallets={[rainbow, metaMask]} /> },
  ])(
    "asks no relay for a code on a phone until the user wants the links, with a state $name",
    async ({ ui }) => {
      pretendIphone();
      await page.viewport(320, 640);
      await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
      onTestFinished(async () => {
        await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
      });
      const mobile = mockPairingWallet();
      render(ui, [mobile]);
      await expect.element(row("Open a wallet app")).toBeVisible();
      await settled();
      expect(mobile.count()).toBe(0);
      await expectTouchable();
      await expectAccessible();
      await row("Open a wallet app").click();
      const link = page.getByRole("link", { name: "Rainbow" });
      await expect.element(link).toHaveAttribute("href", expect.stringContaining("rnbwapp.com"));
      expect(mobile.count()).toBe(1);
      expect(hasSlot("show-links")).toBe(false);
    },
  );

  test("keeps the focus of a user whose button makes way for the links", async () => {
    pretendIphone();
    const mobile = mockPairingWallet();
    render(<ConnectPanel mobileWallets={[rainbow]} />, [mobile]);
    const title = page.getByRole("heading", { name: "Connect wallet" });
    await row("Open a wallet app").click();
    await expect.element(title).toHaveFocus();
    mobile.fail(new Error("No relay"));
    await row("Try again").click();
    await expect.element(page.getByRole("link", { name: "Rainbow" })).toBeVisible();
    await expect.element(title).toHaveFocus();
  });

  test("leaves the focus and the scroll position alone unless the user was in it", async () => {
    render(
      <>
        <div style={{ height: "150vh" }}>
          <button type="button">Elsewhere</button>
        </div>
        <Login />
      </>,
      [lockedWallet({ id: "first" })],
    );
    await expect.element(row("Locked Wallet")).toBeInTheDocument();
    // The app moves the panel along, as a script or a wallet might.
    const moveAlong = () =>
      row("Use my phone")
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    moveAlong();
    await expect.poll(() => slot("connect-panel").dataset["view"]).toBe("pending");
    await settled();
    expect(document.activeElement).toBe(document.body);
    expect(scrollY).toBe(0);
    // Nor for a script that presses a button in it.
    slot("back").click();
    await expect.poll(() => slot("connect-panel").dataset["view"]).toBe("picker");
    expect(document.activeElement).toBe(document.body);
    moveAlong();
    // The same for a user who has been in it, and left.
    await row("Back").click();
    await expect.element(page.getByRole("heading", { name: "Connect wallet" })).toHaveFocus();
    await row("Elsewhere").click();
    moveAlong();
    await expect.poll(() => slot("connect-panel").dataset["view"]).toBe("pending");
    await expect.element(row("Elsewhere")).toHaveFocus();
  });

  test("shares one phone with the dialog of the button", async () => {
    const mobile = mockPairingWallet();
    render(
      <>
        <ConnectButton />
        <ConnectPanel />
      </>,
      [mobile],
    );
    await row(/Scan QR code/).click();
    await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await row("Connect wallet").click();
    await dialog.getByRole("button", { name: /Scan QR code/ }).click();
    await expect.element(dialog.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await settled();
    expect(mobile.active()).toBe(1);
    mobile.approve();
    await expect.poll(() => slot("connect-button").dataset["state"]).toBe("connected");
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
  });

  test("renders nothing for a user who is already connected", async () => {
    const seen = titles();
    const { config, connectedIds } = render(<ConnectPanel />, [mockWallet({ isAuthorized: true })]);
    await config.storage?.setItem("recentConnectorId", "mock");
    await expect.poll(connectedIds).toEqual(["mock"]);
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
    // Only the outline, which has the same title, was there until then.
    expect(seen).toEqual(["Connect wallet"]);
  });

  test("works next to the button, which keeps its own dialog", async () => {
    render(
      <>
        <ConnectButton />
        <ConnectPanel />
      </>,
      [mockWallet()],
    );
    await row("Mock Wallet").click();
    await expect.poll(() => slot("connect-button").dataset["state"]).toBe("connected");
    await expect.poll(() => hasSlot("connect-panel")).toBe(false);
    expect(hasSlot("connect-modal")).toBe(false);
  });
});
