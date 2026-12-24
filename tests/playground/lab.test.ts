import { resolve } from "node:path";
import { type Browser, chromium, type FrameLocator, type Page } from "playwright";
import { createServer } from "vite-plus";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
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
  await page.goto(url);
  const demo: FrameLocator = page.frameLocator("iframe");
  const press = (name: string): Promise<void> =>
    page.getByRole("button", { name, exact: true }).click();
  /** What the lab says about the demo, such as `connected / account`. */
  const says = (text: string): Promise<void> =>
    page.locator(".stage footer").filter({ hasText: text }).waitFor();
  return { page, demo, press, says };
}

/** The same for the page with the user's own wallets, where this chain and this relay answer. */
async function openRealWallets(
  onFinished: (cleanUp: () => Promise<void>) => void,
  extensions: (typeof METAMASK)[],
) {
  const { page } = await openLab(onFinished, { extensions });
  const context = page.context();
  const sockets: URL[] = [];
  await context.routeWebSocket(/relay\.walletconnect/, (socket) => {
    sockets.push(new URL(socket.url()));
  });
  await context.route(/walletconnect\.(org|com)/, (route) => route.fulfill({ body: "" }));
  const answers: Record<string, unknown> = {
    eth_getBalance: "0x14d1120d7b160000",
    eth_blockNumber: "0x10",
    eth_getTransactionReceipt: {
      blockNumber: "0x10",
      status: "0x1",
      transactionHash: `0x${"ab".repeat(32)}`,
      logs: [],
    },
  };
  await context.route(
    ({ origin }) => origin !== new URL(url).origin,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const { id, method }: { id: number; method: string } = route.request().postDataJSON();
      const result = answers[method];
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: {
          jsonrpc: "2.0",
          id,
          ...(result === undefined ? { error: { code: -32000, message: "No" } } : { result }),
        },
      });
    },
  );
  await page.getByRole("link", { name: "Use my wallets" }).click();
  await page.locator('[data-slot="connect-button"][data-state="disconnected"]').waitFor();
  return { page, sockets };
}

const slot = (demo: FrameLocator, name: string) => demo.locator(`[data-slot="${name}"]`);

/** Runs in the page: whether something in `element` is wider than the room it has. */
const isCut = (element: Element): boolean =>
  [element, ...element.querySelectorAll("*")].some(
    ({ scrollWidth, clientWidth, tagName }) =>
      tagName !== "INPUT" && clientWidth > 1 && scrollWidth > clientWidth + 1,
  );

describe.concurrent("the Bug Lab", () => {
  test("restores one wallet out of three, and forgets it for good", async ({ onTestFinished }) => {
    const { page, demo, press, says } = await openLab(onTestFinished);
    await press("Restore three wallets");
    await page
      .locator(".proof[data-ok=true]")
      .filter({ hasText: "Pre-intent requests: 0" })
      .waitFor();
    await says("Sessions 1");
    await says("connected / account");
    await slot(demo, "disconnect").click();
    await says("Sessions 0");
    await press("Reload demo");
    await demo.getByRole("button", { name: "Connect wallet" }).waitFor();
    await says("Sessions 0");
  });

  test("gives up on a wallet that never answers", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("Hang authorization");
    await demo.getByRole("button", { name: "Restoring wallet" }).waitFor();
    await demo.getByRole("button", { name: "Connect wallet" }).waitFor({ timeout: 6_000 });
  });

  test("lists every wallet once", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("Duplicate discovery");
    await slot(demo, "wallet-option").first().waitFor();
    expect(await slot(demo, "wallet-name").allInnerTexts()).toEqual(["Fern", "Harbor"]);
  });

  test("keeps the wallets of this browser out of a simulation", async ({ onTestFinished }) => {
    const { page, demo, press } = await openLab(onTestFinished, { extensions: [METAMASK] });
    await press("Duplicate discovery");
    await slot(demo, "wallet-option").first().waitFor();
    // Extensions may announce themselves again at any time.
    const frame = page.frames().find((each) => each !== page.mainFrame());
    await frame?.evaluate(() => window.dispatchEvent(new Event("eip6963:requestProvider")));
    await page.waitForTimeout(300);
    expect(await slot(demo, "wallet-name").allInnerTexts()).toEqual(["Fern", "Harbor"]);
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
    await page.getByText("Pre-intent requests: 0").waitFor();
    await page.locator('[data-slot="connect-button"]').click();
    const names = page.locator('[data-slot="wallet-name"]');
    await names.filter({ hasText: "Rainbow" }).first().waitFor();
    expect(await names.allInnerTexts()).toEqual(expect.arrayContaining(["MetaMask", "Rainbow"]));
    // Seeing the button that pairs is not yet asking for a code.
    expect(sockets).toEqual([]);
    await page.locator('[data-slot="pairing-option"]').click();
    await expect.poll(() => sockets.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(sockets[0]?.searchParams.get("projectId")).toBe("3a8170812b534d0ff9d794f19a901d64");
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

  test("keeps a typed address readable at 320 px", async ({ onTestFinished }) => {
    const { demo, press } = await openLab(onTestFinished);
    await press("320 px");
    const recipient = demo.getByLabel("Recipient");
    await recipient.fill(ATG);
    const pill = demo.locator(".pill");
    await pill.filter({ hasText: "austingriffith.eth" }).waitFor();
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
    await press("Lock wallet");
    await says("/ pending");
    await slot(demo, "back").click();
    await says("/ picker");
    await press("Decline connection");
    await says("/ error");
    await slot(demo, "retry").click();
    await says("Sessions 1");
  });

  test("keeps the draft while a network switch fails, then works", async ({ onTestFinished }) => {
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Fail network switch");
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
    await pill.filter({ hasText: "austingriffith.eth" }).waitFor();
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
    const { demo, press, says } = await openLab(onTestFinished);
    await press("Pair QR");
    await slot(demo, "pairing-qr").waitFor();
    await press("Scan with phone");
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
  });

  test("restyles a running demo without touching its draft", async ({
    expect: check,
    onTestFinished,
  }) => {
    const { demo, press } = await openLab(onTestFinished);
    await demo.getByLabel("Recipient").fill("atg.eth");
    for (const name of ["Try jade", "Dark", "320 px"]) await press(name);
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
