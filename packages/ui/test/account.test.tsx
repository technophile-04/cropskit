import { mockChain, mockWallet, wrongChainWallet } from "@cropskit/testing";
import { AccountPopover, Blockie, ConnectButton } from "@cropskit/ui";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { parseEther } from "viem";
import type { CreateConnectorFn, Transport } from "wagmi";
import {
  ALICE,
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
import { scan } from "./scan.ts";

const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
beforeEach(() => page.viewport(1024, 768));

const button = (name: string | RegExp) => page.getByRole("button", { name });
const trigger = page.getByRole("button", { name: new RegExp(ALICE_SHORT) }).first();

/** Renders UI for a user whose wallet is connected. */
async function connected(
  ui: ReactNode,
  connector: CreateConnectorFn = mockWallet(),
  chain?: Transport,
) {
  const app = render(ui, [connector], chain);
  await expect.poll(() => app.config.state.status).toBe("disconnected");
  const [only] = app.config.connectors;
  if (!only) throw new Error("No connector");
  const { connect } = await import("wagmi/actions");
  await connect(app.config, { connector: only });
  return app;
}

/** What the page writes to the clipboard, or how the browser refuses. */
function clipboard(refuse = false): string[] {
  const written: string[] = [];
  const spy = vi.spyOn(navigator.clipboard, "writeText").mockImplementation(async (text) => {
    if (refuse) throw new DOMException("Denied", "NotAllowedError");
    written.push(text);
  });
  onTestFinished(() => spy.mockRestore());
  return written;
}

describe("the connected button", () => {
  test("says who and where, with the network as a mark alone", async () => {
    await connected(<ConnectButton />);
    await expect.element(trigger).toHaveAccessibleName(`${ALICE_SHORT} Ethereum`);
    expect(slot("connect-button").textContent).toBe(ALICE_SHORT);
    expect(slot("connect-button").dataset).toMatchObject({
      state: "connected",
      networkStatus: "supported",
      address: ALICE,
    });
    await expectAccessible();
  });

  test("warns about an unsupported network with a mark, not a banner", async () => {
    await connected(<ConnectButton />, wrongChainWallet());
    await expect.element(trigger).toHaveAccessibleName(`${ALICE_SHORT} Unsupported network`);
    expect(slot("connect-button").textContent).toBe(ALICE_SHORT);
    expect(slot("connect-button").dataset).toMatchObject({
      state: "unsupported-chain",
      networkStatus: "unsupported",
      address: ALICE,
    });
    await expectAccessible();
  });
});

describe("who the user is", () => {
  test("is a name that ENS confirms in both directions", async () => {
    await connected(
      <ConnectButton resolveEns />,
      undefined,
      mockChain({ ens: [{ address: ALICE, name: "alice.eth" }] }),
    );
    await expect.element(button("alice.eth Ethereum")).toBeVisible();
    await button("alice.eth Ethereum").click();
    await expect.element(dialog.getByText("alice.eth")).toBeVisible();
    // The name never hides the address.
    await expect.element(dialog.getByText("0xf39F…2266")).toBeVisible();
  });

  test("is not a name that belongs to someone else", async () => {
    const chain = mockChain({ ens: [{ address: ALICE, name: "vitalik.eth", owner: BOB }] });
    const { requestCount } = await connected(<ConnectButton resolveEns />, undefined, chain);
    // For the claim, and for who the name belongs to.
    await expect.poll(requestCount).toBeGreaterThanOrEqual(2);
    await settled();
    await expect.element(trigger).toBeVisible();
    expect(hasSlot("ens")).toBe(false);
  });

  test("comes from the app if it already knows", async () => {
    await connected(
      <ConnectButton
        ensName="atg.eth"
        ensAvatar="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"
      />,
    );
    await expect.element(button("atg.eth Ethereum")).toBeVisible();
    expect(slot("avatar").querySelector("img")).not.toBeNull();
  });

  test("asks the network nothing unless the app opted in", async () => {
    const { requestCount } = await connected(<ConnectButton />);
    await trigger.click();
    await expect.element(dialog).toBeVisible();
    await settled();
    expect(requestCount()).toBe(0);
    expect(hasSlot("balance")).toBe(false);
  });
});

describe("the blockie", () => {
  // Recorded from `ethereum-blockies-base64`, so that users see the picture that wallets show.
  test.each([
    [
      ALICE,
      ["45,249,130", "180,156,18", "248,163,107"],
      [
        "01100110",
        "11111111",
        "01122110",
        "11100111",
        "12111121",
        "01111110",
        "10100101",
        "10111101",
      ],
    ],
    [
      BOB,
      ["9,172,156", "219,137,6", "241,173,85"],
      [
        "01122110",
        "21222212",
        "01211210",
        "12022021",
        "01011010",
        "12211221",
        "12200221",
        "21211212",
      ],
    ],
  ])("of %s is the one other wallets draw", async (address, colors, rows) => {
    render(<Blockie address={address} />);
    await expect.poll(() => document.querySelector("svg")).not.toBeNull();
    const svg = document.querySelector("svg");
    if (!svg) throw new Error("No blockie");
    svg.setAttribute("width", "80");
    svg.setAttribute("height", "80");
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await image.decode();
    const context = new OffscreenCanvas(80, 80).getContext("2d");
    context?.drawImage(image, 0, 0);
    const drawn = rows.map((_, y) =>
      Array.from({ length: 8 }, (__, x) => {
        const pixel = context?.getImageData(x * 10 + 5, y * 10 + 5, 1, 1).data ?? [];
        // Rounding of `hsl()` differs by one between decoders.
        return colors.findIndex((color) =>
          color.split(",").every((part, i) => Math.abs(Number(part) - (pixel[i] ?? 0)) <= 1),
        );
      }).join(""),
    );
    expect(drawn).toEqual(rows);
  });
});

describe("the account", () => {
  test("copies the whole address, and says so", async () => {
    const written = clipboard();
    await connected(<ConnectButton />);
    await trigger.click();
    await expect.element(dialog).toHaveAccessibleName("Account");
    expect(slot("account-popover").dataset).toMatchObject({ state: "open", view: "account" });
    await expectAccessible();
    await expectTouchable();
    await button(/^Copy address/).click();
    await expect.element(page.getByText("Address copied")).toBeInTheDocument();
    expect(slot("copy-address").dataset["outcome"]).toBe("copied");
    expect(written).toEqual([ALICE]);
    await expect
      .poll(() => slot("copy-address").dataset["outcome"], { timeout: 3_000 })
      .toBeUndefined();
  });

  test("counts from the last click when the user copies twice", async () => {
    clipboard();
    await connected(<ConnectButton />);
    await trigger.click();
    await button(/^Copy address/).click();
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await button(/^Copy address/).click();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(slot("copy-address").dataset["outcome"]).toBe("copied");
  });

  test("selects the address for the user when the browser refuses to copy", async () => {
    clipboard(true);
    await connected(<ConnectButton />);
    await trigger.click();
    await button(/^Copy address/).click();
    await expect.element(dialog).toHaveAccessibleName("Receive");
    await expect.poll(() => String(getSelection())).toBe(ALICE);
  });

  test("leads off an unsupported network in words too", async () => {
    await connected(<ConnectButton showBalance />, wrongChainWallet());
    await trigger.click();
    await expectAccessible();
    await expectTouchable();
    await button("Unsupported network · Switch").click();
    await expect.element(dialog).toHaveAccessibleName("Switch network");
  });

  test("shows a code with the address alone, and goes back to where the user was", async () => {
    await connected(<ConnectButton />);
    await trigger.click();
    await button("Receive address").click();
    await expect.element(dialog).toHaveAccessibleName("Receive");
    expect(slot("account-popover").dataset["view"]).toBe("receive");
    expect(await scan(slot("receive-qr"))).toBe(ALICE);
    await expect.element(page.getByText(ALICE)).toBeVisible();
    await expectAccessible();
    await button("Back").click();
    await expect.element(button("Receive address")).toHaveFocus();
  });

  test("shows the balance if the app wants it", async () => {
    const chain = mockChain({ balance: parseEther("1.5") });
    await connected(<ConnectButton showBalance />, undefined, chain);
    await trigger.click();
    await expect.element(page.getByText("1.5 ETH")).toBeVisible();
  });

  test("holds the place of the balance while it loads, and says so without showing words", async () => {
    let answer: ((balance: string) => void) | undefined;
    const chain = mockChain({
      answers: { eth_getBalance: () => new Promise((resolve) => (answer = resolve)) },
    });
    await connected(<ConnectButton showBalance />, undefined, chain);
    await trigger.click();
    await expect.poll(() => answer).toBeDefined();
    const line = slot("balance");
    expect(line.textContent).toBe("Loading balance");
    expect(line.querySelector("[data-visually-hidden]")?.textContent).toBe("Loading balance");
    const bar = line.querySelector("[data-slot=skeleton]");
    expect(bar && getComputedStyle(bar)).toMatchObject({ width: "56px", height: "8px" });
    const { height } = getComputedStyle(line);
    await expectAccessible();
    answer?.("0x14d1120d7b160000");
    await expect.element(page.getByText("1.5 ETH")).toBeVisible();
    expect(getComputedStyle(line).height).toBe(height);
  });

  test("admits it when the balance cannot be read", async () => {
    await connected(<ConnectButton showBalance />);
    await trigger.click();
    await expect.element(page.getByText("Balance unavailable")).toBeVisible();
  });

  test("links to the chain's explorer, and has room for the app's own actions", async () => {
    const reveal = vi.fn();
    await connected(
      <ConnectButton accountActions={<button onClick={reveal}>Reveal private key</button>} />,
    );
    await trigger.click();
    await expect
      .element(page.getByRole("link", { name: "View on explorer" }))
      .toHaveAttribute("href", `https://etherscan.io/address/${ALICE}`);
    await button("Reveal private key").click();
    expect(reveal).toHaveBeenCalledOnce();
    await expectAccessible();
  });

  test("lines up the icons and the words of its rows", async () => {
    await connected(<ConnectButton />);
    await trigger.click();
    await settled();
    const rows = ["receive", "explorer", "disconnect"].map((name) => {
      const row = slot(name);
      const icon = row.querySelector("[data-icon]");
      const words = document.createRange();
      const text = [...row.childNodes].find(({ nodeType }) => nodeType === Node.TEXT_NODE);
      if (!icon || !text) throw new Error(`The ${name} row has no icon or no words`);
      words.selectNodeContents(text);
      return { icon: icon.getBoundingClientRect().left, words: words.getBoundingClientRect().left };
    });
    const [first] = rows;
    expect(rows).toEqual([first, first, first]);
    expect(first?.icon).toBeLessThan(first?.words ?? 0);
  });

  test("lets the app's own action close the account", async () => {
    const support = vi.fn();
    await connected(
      <ConnectButton
        accountActions={(close) => (
          <button
            onClick={() => {
              support();
              close();
            }}
          >
            Contact support
          </button>
        )}
      />,
    );
    await trigger.click();
    await expectAccessible();
    await button("Contact support").click();
    expect(support).toHaveBeenCalledOnce();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  });

  test.each([
    ["light", 1024],
    ["dark", 1024],
    ["light", 320],
  ])(
    "keeps the network's logo in place under the pointer, in %s at %i px",
    async (scheme, width) => {
      await page.viewport(width, 768);
      document.documentElement.classList.add(scheme);
      await connected(<ConnectButton />);
      await trigger.click();
      await settled();
      const control = slot("network-button");
      /** The logo and the chevron, from the middle of what the user presses. */
      const layout = () => {
        const { x, y, width: wide, height } = control.getBoundingClientRect();
        return ['[data-slot="chain-logo"]', '[data-icon="down"]'].map((part) => {
          const element = control.querySelector(part);
          if (!element) throw new Error(`The network button has no ${part}`);
          const box = element.getBoundingClientRect();
          return {
            left: box.left - (x + wide / 2),
            right: box.right - (x + wide / 2),
            offCenter: Math.abs(box.top + box.height / 2 - (y + height / 2)),
            isShown: element.checkVisibility({ opacityProperty: true }),
          };
        });
      };
      const atRest = layout();
      const [logo, chevron] = atRest;
      if (!logo || !chevron) throw new Error("Nothing to measure");
      for (const part of atRest) {
        expect(part.isShown).toBe(true);
        expect(part.offCenter).toBeLessThan(0.6);
      }
      // A portrait with soft corners, with the logo on a ground that stands out from the chip around it.
      const [portrait] = slot("portrait").children;
      const [badge] = control.children;
      if (!portrait || !badge) throw new Error("No portrait, or no logo on it");
      expect(getComputedStyle(portrait).borderRadius).toBe("14.4px");
      const ground = getComputedStyle(badge);
      const chip = getComputedStyle(control, "::before");
      expect(ground.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
      expect(ground.backgroundColor).not.toBe(chip.backgroundColor);
      // Side by side, with as much room on the left as on the right.
      expect(chevron.left).toBeGreaterThanOrEqual(logo.right);
      expect(Math.abs(logo.left + chevron.right)).toBeLessThan(2.1);

      await userEvent.hover(control);
      await settled();
      expect(control.matches(":hover")).toBe(true);
      expect(layout()).toEqual(atRest);
      await expectAccessible();
    },
  );

  test("disconnects with one click, by keyboard too, and hands the focus back", async () => {
    const { connectedIds } = await connected(<ConnectButton />);
    await expect.element(trigger).toBeVisible();
    await userEvent.keyboard("{Tab}{Enter}");
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(dialog).toBeVisible();
    (await button("Disconnect").findElement()).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(connectButton).toHaveFocus();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(connectedIds()).toEqual([]);
  });

  test("closes when the user clicks its button again, or elsewhere", async () => {
    await connected(<ConnectButton />);
    await trigger.click();
    await expect.element(dialog).toBeVisible();
    await trigger.click();
    await expect.element(dialog).not.toBeInTheDocument();
    await trigger.click();
    await expect.element(dialog).toBeVisible();
    await userEvent.click(document.documentElement, { position: { x: 5, y: 700 } });
    await expect.element(dialog).not.toBeInTheDocument();
  });

  test("opens from a button of the app's own", async () => {
    await connected(
      <AccountPopover>
        <button>My account</button>
      </AccountPopover>,
    );
    await button("My account").click();
    await expect.element(dialog).toHaveAccessibleName("Account");
  });

  test("is a sheet on a small screen", async () => {
    await page.viewport(320, 640);
    await connected(
      <ConnectButton showBalance ensName="a-rather-long-name-for-a-small-screen.eth" />,
    );
    await button(/a-rather-long-name/).click();
    await expect.element(dialog).toBeVisible();
    await expectTouchable();
    expect(slot("account-popover").getBoundingClientRect()).toMatchObject({
      left: 0,
      right: 320,
      bottom: 640,
    });
    await expectAccessible();
    await button("Receive address").click();
    await expectTouchable();
    expect(await scan(slot("receive-qr"))).toBe(ALICE);
  });
});
