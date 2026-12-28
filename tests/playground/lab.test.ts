import { resolve } from "node:path";
import { type Browser, chromium, type FrameLocator, type Page } from "playwright";
import { createServer } from "vite-plus";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { mockChain, type MockEnsEntry } from "@cropskit/testing";
import { installExtension } from "./extension.ts";

type Server = Awaited<ReturnType<typeof createServer>>;
let server: Server;
let browser: Browser;
let url: string;

beforeAll(async () => {
  server = await createServer({
    root: resolve(import.meta.dirname, "../../apps/playground"),
    cacheDir: "node_modules/.vite-test",
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  await server.listen();
  url = server.resolvedUrls?.local[0] ?? "";
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser.close();
  await server.close();
});

const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
const METAMASK = { name: "MetaMask", rdns: "io.metamask", allFrames: true };
const RAINBOW = { name: "Rainbow", rdns: "me.rainbow", allFrames: false };

/** The account in the fake extensions, and what it is called on mainnet. */
const ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const NAMED: MockEnsEntry = {
  address: ACCOUNT,
  name: "someone.eth",
  avatar:
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
};

type LabOptions = {
  /** What is installed in this browser. */
  extensions?: (typeof METAMASK)[];
};

/** Opens the lab with nothing remembered. Requests to other websites fail the test. */
async function openLab(
  onFinished: (cleanUp: () => Promise<void>) => void,
  { extensions = [] }: LabOptions = {},
) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  context.setDefaultTimeout(10_000);
  const complaints: string[] = [];
  onFinished(async () => {
    await context.close();
    expect(complaints).toEqual([]);
  });
  const page: Page = await context.newPage();
  page.on("pageerror", (error) => complaints.push(error.message));
  await context.route(
    (asked) => asked.protocol.startsWith("http") && asked.origin !== new URL(url).origin,
    async (route) => {
      complaints.push(`request to ${route.request().url()}`);
      await route.abort();
    },
  );
  for (const extension of extensions) await context.addInitScript(installExtension, extension);
  await page.goto(`${url}?lab`);
  const demo: FrameLocator = page.frameLocator("iframe");
  const press = (name: string): Promise<void> =>
    page.getByRole("button", { name, exact: true }).click();
  /** What the lab says about the demo, such as `connected / account`. */
  const says = (text: string): Promise<void> =>
    page.locator("[data-debug]").filter({ hasText: text }).waitFor();
  return { page, demo, press, says };
}

/** The same for the page with the user's own wallets, where this chain and this relay answer. */
async function openRealWallets(
  onFinished: (cleanUp: () => Promise<void>) => void,
  extensions: (typeof METAMASK)[],
  /** Anything that a link to this page may also ask for. */
  query = "",
) {
  const { page } = await openLab(onFinished, { extensions });
  const context = page.context();
  const sockets: URL[] = [];
  /** What the page asked the chain. */
  const requests: string[] = [];
  await context.routeWebSocket(/relay\.walletconnect/, (socket) => {
    sockets.push(new URL(socket.url()));
  });
  await context.route(/walletconnect\.(org|com)/, (route) => route.fulfill({ body: "" }));
  const chain = mockChain({
    balance: 1_500_000_000_000_000_000n,
    ens: [NAMED],
    answers: {
      eth_blockNumber: () => "0x10",
      eth_getTransactionReceipt: () => ({
        blockNumber: "0x10",
        status: "0x1",
        transactionHash: `0x${"ab".repeat(32)}`,
        logs: [],
      }),
    },
  })({});
  await context.route(
    ({ origin }) => origin !== new URL(url).origin,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const {
        id,
        method,
        params,
      }: { id: number; method: string; params: [{ data: `0x${string}` }] } = route
        .request()
        .postDataJSON();
      requests.push(method);
      const answer = await chain.request({ method, params }).then(
        (result) => ({ result }),
        ({ code, message }) => ({ error: { code, message } }),
      );
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: { jsonrpc: "2.0", id, ...answer },
      });
    },
  );
  if (query) await page.goto(`${url}preview.html?real&${query}`);
  else await page.getByRole("link", { name: "Try it with my own wallet" }).click();
  await page.locator('[data-slot="connect-button"][data-state="disconnected"]').waitFor();
  return { page, sockets, requests };
}

const slot = (demo: FrameLocator, name: string) => demo.locator(`[data-slot="${name}"]`);

/** Runs in the page: whether something in `element` is wider than the room it has. */
const isCut = (element: Element): boolean =>
  [element, ...element.querySelectorAll("*")].some(
    ({ scrollWidth, clientWidth, tagName }) =>
      tagName !== "INPUT" && clientWidth > 1 && scrollWidth > clientWidth + 1,
  );

describe.concurrent("the playground", () => {
  test("says in plain words what it is, and names only problems that were reported", async ({
    onTestFinished,
  }) => {
    const { page } = await openLab(onTestFinished);
    await page.goto(url);
    await page.getByText("Nothing has left this page.").waitFor();
    const words = await page.locator("body").innerText();
    expect(words).not.toMatch(/pre-intent|hostile|project id for|bug lab|egress|dedupe|…/i);
    expect(await page.locator("input[name=projectId], [data-debug]").count()).toBe(0);
    // Nobody can blame a kit without a link to where someone else did.
    for (const card of await page.locator(".card").all()) {
      const links = await card.getByRole("link").count();
      expect((await card.innerText()).includes("hand-built")).toBe(links === 0);
    }
    const numbers = page.getByRole("table");
    for (const [row, values] of [
      [
        "Runs on",
        ["wagmi 3, React 19", "wagmi 2, React 19", "wagmi 2, React 18", "wagmi 3, React 19"],
      ],
      ["JavaScript the kit adds at page load", ["93 kB", "568 kB", "597 kB", "748 kB"]],
      ["Requests in 10 idle seconds, before any click", ["0", "2", "45", "17"]],
      ["License", ["MIT", "MIT", "BSD-2-Clause", "Proprietary (Reown Community License)"]],
    ] as const)
      expect(
        await numbers.getByRole("row").filter({ hasText: row }).getByRole("cell").allInnerTexts(),
      ).toEqual(values);
  });

  test("shows whole columns of the numbers on a phone, and never cuts a word", async ({
    onTestFinished,
  }) => {
    const { page } = await openLab(onTestFinished);
    const table = page.getByRole("region", { name: "Kits side by side" });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const { room, cells, isPageWider } = await table.evaluate((region) => ({
        room: region.getBoundingClientRect(),
        cells: [...region.querySelectorAll("thead > tr > *")].map((cell) =>
          cell.getBoundingClientRect(),
        ),
        isPageWider: document.documentElement.scrollWidth > innerWidth,
      }));
      expect(isPageWider).toBe(false);
      expect(cells.at(-1)?.right).toBeGreaterThan(room.right);
      // The edge of the table is also the edge of a column.
      expect(cells.some(({ right }) => Math.abs(right - room.right) < 1)).toBe(true);
      expect(
        await table
          .locator("th, td")
          .evaluateAll((all) =>
            all.some(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth),
          ),
      ).toBe(false);
    }
  });

  test("restores one wallet out of three, and forgets it for good", async ({ onTestFinished }) => {
    const { page, demo, press, says } = await openLab(onTestFinished);
    await press("Reload with three wallets");
    await page
      .locator(".counter[data-ok=true]")
      .getByText("0 requests left this page before your first click.")
      .waitFor();
    await says("Sessions 1");
    await says("connected / account");
    await slot(demo, "disconnect").click();
    await says("Sessions 0");
    await press("Reload the page");
    await demo.getByRole("button", { name: "Connect wallet" }).waitFor();
    await says("Sessions 0");
  });

  test("gives up on a wallet that never answers", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("Freeze the wallet");
    await demo.getByRole("button", { name: "Restoring wallet" }).waitFor();
    await demo.getByRole("button", { name: "Connect wallet" }).waitFor({ timeout: 6_000 });
  });

  test("lists every wallet once", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("Announce everything three times");
    await slot(demo, "wallet-option").first().waitFor();
    expect(await slot(demo, "wallet-name").allInnerTexts()).toEqual(["Fern", "Harbor"]);
  });

  test("keeps the wallets of this browser out of a simulation", async ({ onTestFinished }) => {
    const { page, demo, press } = await openLab(onTestFinished, { extensions: [METAMASK] });
    await press("Announce everything three times");
    await slot(demo, "wallet-option").first().waitFor();
    // Extensions may announce themselves again at any time.
    const frame = page.frames().find((each) => each !== page.mainFrame());
    await frame?.evaluate(() => window.dispatchEvent(new Event("eip6963:requestProvider")));
    await page.waitForTimeout(300);
    expect(await slot(demo, "wallet-name").allInnerTexts()).toEqual(["Fern", "Harbor"]);
  });

  test("lets the wallets of this browser be heard again once a simulation is over", async ({
    onTestFinished,
  }) => {
    const { page, demo, press } = await openLab(onTestFinished);
    // An extension that lets others replace it where old apps look.
    await page.addInitScript(() => Reflect.set(window, "ethereum", { name: "Someone else's" }));
    await press("Announce everything three times");
    await slot(demo, "wallet-option").first().waitFor();
    const frame = page.frames().find((each) => each !== page.mainFrame());
    const legacyName = () =>
      frame?.evaluate(() => {
        const legacy: unknown = Reflect.get(window, "ethereum");
        return legacy instanceof Object && "name" in legacy ? legacy.name : undefined;
      });
    expect(await legacyName()).toBeUndefined();
    /** Whether the page hears of a wallet that is not part of the simulation, and of how many that are. */
    const heard = () =>
      frame?.evaluate(() => {
        const names: string[] = [];
        const onAnnounce = (event: Event): void => {
          if (event instanceof CustomEvent) names.push(event.detail.info.name);
        };
        window.addEventListener("eip6963:announceProvider", onAnnounce);
        window.dispatchEvent(new Event("eip6963:requestProvider"));
        const detail = { info: { name: "Someone else's" }, provider: {} };
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
        window.removeEventListener("eip6963:announceProvider", onAnnounce);
        return [...new Set(names)];
      });
    expect(await heard()).toEqual(["Fern", "Harbor"]);
    await frame?.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    expect(await heard()).toEqual(["Someone else's"]);
    expect(await legacyName()).toBe("Someone else's");
  });

  test("shows only what a wallet needs in the account", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Account");
    await says("connected / account");
    const actions = slot(demo, "account-actions").locator("button, a");
    expect((await actions.allInnerTexts()).map((text) => text.trim())).toEqual([
      "Receive address",
      "View on explorer",
      "Disconnect",
    ]);
  });

  test("refuses a transfer that makes no sense, and says why", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Account");
    await says("connected / account");
    await slot(demo, "close").click();
    const recipient = demo.getByLabel("Recipient");
    const amount = demo.getByLabel("Amount");
    const send = demo.getByRole("button", { name: /^Send .*ETH$/ });
    await send.click();
    await demo.getByText("Enter an ENS name or an address.").waitFor();
    await recipient.fill("0x1234");
    await demo.getByText("An address is 0x and 40 characters. This has 4.").waitFor();
    expect(await recipient.getAttribute("aria-invalid")).toBe("true");
    await recipient.fill("atg.eth");
    await demo.locator(".pill").waitFor();
    expect(await recipient.getAttribute("aria-invalid")).toBe("false");
    for (const [text, problem] of [
      ["-1", "Enter a positive number, such as 0.0001."],
      ["0", "Enter more than 0."],
      ["2", "That is more than your 1.5 ETH."],
    ] as const) {
      await amount.fill(text);
      await send.click();
      await demo.getByText(problem).waitFor();
      expect(await amount.getAttribute("aria-invalid")).toBe("true");
      expect(await amount.evaluate((element) => element.matches(":focus"))).toBe(true);
    }
    // Nothing got as far as the wallet.
    expect(await demo.getByRole("dialog").count()).toBe(0);
  });

  test("sends and signs with a simulated wallet, which can say no", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Account");
    await says("connected / account");
    await slot(demo, "close").click();
    const status = demo.locator("form > [role=status]");
    const prompt = demo.getByRole("dialog", { name: "Fern" });
    const send = demo.getByRole("button", { name: "Send 0.0001 ETH" });
    await demo.getByLabel("Recipient").fill("atg.eth");
    await demo.locator(".pill").waitFor();

    await send.click();
    await prompt.getByText(`Send 0.0001 ETH to ${ATG}`).waitFor();
    await status.getByText("Check your wallet").waitFor();
    await prompt.getByRole("button", { name: "Reject" }).click();
    await status.getByText("You declined, so nothing was sent.").waitFor();
    await status.getByText("E_USER_REJECTED").waitFor();

    // What was said about the last draft does not hold for the next one.
    await demo.getByLabel("Amount").fill("0.0002");
    expect(await status.innerText()).toBe("Simulation only. Nothing will be sent.");
    await demo.getByRole("button", { name: "Send 0.0002 ETH" }).click();
    await prompt.getByRole("button", { name: "Confirm" }).click();
    await status.getByText("Confirmed").waitFor();
    await demo.getByLabel("Recipient").fill("austingriffith.eth");
    expect(await status.innerText()).toBe("Simulation only. Nothing will be sent.");

    const sign = demo.getByRole("button", { name: "Sign message" });
    await sign.click();
    await prompt.getByRole("button", { name: "Reject" }).click();
    await status.getByText("You declined, so nothing was signed.").waitFor();
    await sign.click();
    await prompt.getByRole("button", { name: "Confirm" }).click();
    await status.getByText("Signed").waitFor();
  });

  test("lists every wallet of this browser, outside of any frame", async ({ onTestFinished }) => {
    const { page, sockets } = await openRealWallets(onTestFinished, [METAMASK, RAINBOW]);
    await page.getByText("Nothing has left this page.").waitFor();
    await page.locator('[data-slot="connect-button"]').click();
    const names = page.locator('[data-slot="wallet-name"]');
    await names.filter({ hasText: "Rainbow" }).first().waitFor();
    expect(await names.allInnerTexts()).toEqual(expect.arrayContaining(["MetaMask", "Rainbow"]));
    // Seeing the button that pairs is not yet asking for a code.
    expect(sockets).toEqual([]);
    await page.locator('[data-slot="pairing-option"]').click();
    await expect.poll(() => sockets.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(sockets[0]?.searchParams.get("projectId")).toBe("3a8170812b534d0ff9d794f19a901d64");
    // The page owns up to it, and says that it was the user who asked.
    await page
      .getByText(/^0 requests left this page before your first click\. \d+ requests? since\.$/)
      .waitFor();
  });

  test("opens the user's own wallet, and copes with every answer", async ({ onTestFinished }) => {
    const { page } = await openRealWallets(onTestFinished, [RAINBOW]);
    const willAnswer = (answer: "approve" | "reject"): Promise<unknown> =>
      page.evaluate((next) => window.fakeExtension?.answers.push(next), answer);
    await page.locator('[data-slot="connect-button"]').click();
    await page.locator('[data-slot="wallet-option"]').click();
    await page.locator('[data-slot="connect-button"][data-state="connected"]').waitFor();
    await page.locator('[data-slot="connect-modal"]').waitFor({ state: "detached" });
    const status = page.locator("form > [role=status]");
    const sign = page.getByRole("button", { name: "Sign message" });
    const send = page.getByRole("button", { name: "Send 0.0001 ETH" });

    // A wallet that never answers does not trap anyone.
    await sign.click();
    await status.getByText("Check your wallet").waitFor();
    await page.getByRole("button", { name: "Stop waiting" }).click();
    await willAnswer("reject");
    await sign.click();
    await status.getByText("E_USER_REJECTED").waitFor();

    await page.getByLabel("Recipient").fill(ATG);
    await willAnswer("reject");
    await send.click();
    await status.getByText("You declined, so nothing was sent.").waitFor();
    await willAnswer("approve");
    await send.click();
    await status.getByText("Confirmed in block 16.").waitFor();
    const link = status.getByRole("link", { name: "View transaction" });
    expect(await link.getAttribute("href")).toBe(`https://etherscan.io/tx/0x${"ab".repeat(32)}`);
    const prompts = await page.evaluate(() => window.fakeExtension?.prompts);
    expect(prompts?.at(-1)).toMatchObject({
      method: "eth_sendTransaction",
      // 0.0001 ETH in wei.
      params: [{ to: ATG, value: "0x5af3107a4000" }],
    });
  });

  test("shows the name and picture of the user's own account, once there is one", async ({
    onTestFinished,
  }) => {
    const { page, requests } = await openRealWallets(onTestFinished, [RAINBOW], "scenario=account");
    await page.locator('[data-slot="connect-button"]').click();
    await page.locator('[data-slot="wallet-option"]').waitFor();
    expect(requests).toEqual([]);
    await page.locator('[data-slot="wallet-option"]').click();
    // Nobody touched the form, which used to be what started this.
    const button = page.locator('[data-slot="connect-button"][data-state="connected"]');
    await button.filter({ hasText: "someone.eth" }).waitFor();
    await button.locator(`img[src="${NAMED.avatar}"]`).waitFor();
  });

  test("never puts anyone else's name in the user's own transfer", async ({ onTestFinished }) => {
    // The simulated account of this view goes by `atg.eth`. Real ETH must not go there.
    const { page } = await openRealWallets(onTestFinished, [RAINBOW], "scenario=account");
    await page.locator('[data-slot="connect-button"]').click();
    await page.locator('[data-slot="wallet-option"]').click();
    await page.locator('[data-slot="connect-modal"]').waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Me", exact: true }).click();
    expect(await page.getByLabel("Recipient").inputValue()).toBe(ACCOUNT);
  });

  test("pairs no real phone where it says that nothing will be sent", async ({
    onTestFinished,
  }) => {
    const { page } = await openLab(onTestFinished);
    const sockets: string[] = [];
    await page.context().routeWebSocket(/relay\.walletconnect/, (socket) => {
      sockets.push(socket.url());
    });
    await page.goto(`${url}preview.html?scenario=qr&projectId=${"a1".repeat(16)}`);
    await page.locator('[data-slot="pairing-qr"]').waitFor();
    await page.getByText("Simulation only. Nothing will be sent.").waitFor();
    expect(sockets).toEqual([]);
  });

  test("keeps a typed address readable at 320 px", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("Phone");
    const recipient = demo.getByLabel("Recipient");
    await recipient.fill(ATG);
    const pill = demo.locator(".pill");
    await pill.filter({ hasText: "atg.eth" }).waitFor();
    const [input, name] = [await recipient.boundingBox(), await pill.boundingBox()];
    if (!input || !name) throw new Error("Nothing to measure");
    expect(name.y).toBeGreaterThanOrEqual(input.y + input.height);
    // It had 33 of these pixels when the name stood next to it.
    expect(input.width).toBeGreaterThan(170);
    // The field still cannot hold all of it, so all of it is below too.
    const whole = demo.locator(".typed");
    expect(await whole.innerText()).toBe(ATG);
    expect(await whole.isVisible()).toBe(true);
    expect(await demo.locator("form").evaluate(isCut)).toBe(false);
  });

  test("offers a way out of a locked wallet, and a second chance after a decline", async ({
    onTestFinished,
  }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Lock the wallet");
    await says("/ pending");
    await slot(demo, "back").click();
    await says("/ picker");
    await press("Someone clicks Reject");
    await says("/ error");
    await slot(demo, "retry").click();
    await says("Sessions 1");
  });

  test("keeps the draft while a network switch fails, then works", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Break the switch");
    await demo.getByRole("alert").waitFor();
    const recipient = demo.getByLabel("Recipient");
    await recipient.fill("atg.eth");
    const input = await recipient.elementHandle();
    await demo.getByRole("button", { name: "Try again" }).click();
    await demo.getByRole("button", { name: "Send 0.0001 ETH" }).waitFor();
    expect(await input?.inputValue()).toBe("atg.eth");
    expect(await input?.isVisible()).toBe(true);
    await says("Sessions 1");
  });

  test("shows who a recipient is, whichever way the user names them", async ({
    onTestFinished,
  }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Account");
    await says("connected / account");
    // The kit looks the avatar up by itself.
    await slot(demo, "portrait").locator("img").waitFor();
    await slot(demo, "network-button").click();
    const testnets = demo.locator("[data-slot=switch]:has([data-testnet])");
    expect(await testnets.allInnerTexts()).toEqual(["Sepolia"]);
    await demo.getByRole("button", { name: "Close" }).click();

    const recipient = demo.getByLabel("Recipient");
    const pill = demo.locator(".pill");
    await recipient.fill("atg.eth");
    await pill.filter({ hasText: "0x34aA…fDF3" }).waitFor();
    await recipient.fill("0x34aA3F359A9D614239015126635CE7732c18fDF3");
    await pill.filter({ hasText: "atg.eth" }).waitFor();
    // Its other name leads to it too, though it does not call itself that.
    await recipient.fill("austingriffith.eth");
    await pill.filter({ hasText: "0x34aA…fDF3" }).waitFor();
    await recipient.fill("nobody.eth");
    await demo.getByText("No address has this name.").waitFor();
    await demo.getByRole("button", { name: "Me", exact: true }).click();
    await pill.filter({ hasText: "0x34aA…fDF3" }).waitFor();
    expect(await recipient.inputValue()).toBe("atg.eth");

    await demo.getByText("Balance 1.5 ETH").waitFor();
    await demo.getByRole("button", { name: "Max" }).click();
    expect(await demo.getByLabel("Amount").inputValue()).toBe("1.5");
  });

  test("gets a user off a network that the app does not have", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Unsupported network");
    await says("unsupported-chain / form");
    await demo.getByRole("button", { name: "Switch network to send" }).waitFor();
    await demo.getByRole("button", { name: "Switch to Ethereum" }).click();
    await says("connected / form");
    await demo.getByRole("button", { name: "Send 0.0001 ETH" }).waitFor();
  });

  test("pairs with a phone over the real SDK and an in-memory relay", async ({
    onTestFinished,
  }) => {
    const { page, demo, press, says } = await openLab(onTestFinished);
    await press("Show a pairing code");
    await slot(demo, "pairing-qr").waitFor();
    await press("Scan it for me");
    await says("Sessions 1");
    await demo.getByRole("button", { name: "0x7099…79C8 Ethereum" }).waitFor();
    // The phone also answers what the app asks for later.
    await slot(demo, "connect-modal").waitFor({ state: "detached" });
    const prompt = demo.getByRole("dialog", { name: "Phone" });
    const sign = demo.getByRole("button", { name: "Sign message" });
    await sign.click();
    await prompt.getByRole("button", { name: "Reject" }).click();
    await demo.getByText("You declined, so nothing was signed.").waitFor();
    await sign.click();
    await prompt.getByRole("button", { name: "Confirm" }).click();
    await demo.getByText("Signed").waitFor();
    // The SDK gives up on its frame after five seconds, and removes it whether or not it is there.
    await page.waitForTimeout(5_500);
  });

  test("survives a change of theme while the demo is between two pages", async ({
    onTestFinished,
  }) => {
    const { page, demo, press } = await openLab(onTestFinished);
    await demo.getByRole("button", { name: "Connect wallet" }).waitFor();
    // What a browser may return in the middle of a navigation: a document without an element.
    const original = await page.evaluateHandle(() => {
      const { prototype } = HTMLIFrameElement;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, "contentDocument");
      Object.defineProperty(prototype, "contentDocument", {
        configurable: true,
        get: () => new Document(),
      });
      return descriptor;
    });
    await press("Dark");
    await page.locator("html.dark").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).count()).toBe(1);
    expect(await demo.locator("html.dark").count()).toBe(0);

    // The next page gets the theme as soon as it has loaded.
    await page.evaluate((descriptor) => {
      if (!descriptor) throw new Error("Nothing to restore");
      Object.defineProperty(HTMLIFrameElement.prototype, "contentDocument", descriptor);
      // A report from the demo renders the lab again, which would apply the theme as well. The lab
      // ignores those that come from elsewhere.
      Object.defineProperty(MessageEvent.prototype, "source", { get: () => null });
    }, original);
    await press("Reload the page");
    await demo.locator("html.dark").waitFor();
  });

  test("restyles a running demo without touching its draft", async ({
    expect: check,
    onTestFinished,
  }) => {
    const { demo, press } = await openLab(onTestFinished);
    await demo.getByLabel("Recipient").fill("atg.eth");
    for (const name of ["Try another theme", "Dark", "Phone"]) await press(name);
    // Everything fits, the resolved address included.
    await demo.locator(".pill").waitFor();
    expect(await demo.locator("form").evaluate(isCut)).toBe(false);
    const button = slot(demo, "connect-button");
    await check
      .poll(() => button.evaluate((element) => getComputedStyle(element).backgroundColor))
      .toBe("rgb(115, 225, 191)");
    await button.click();
    await demo.getByRole("link", { name: "Rainbow" }).click();
    await demo.getByText("Didn’t open?").waitFor();
    expect(await demo.getByLabel("Recipient").inputValue()).toBe("atg.eth");
  });
});
