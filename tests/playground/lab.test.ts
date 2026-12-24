import { resolve } from "node:path";
import { type Browser, chromium, type FrameLocator, type Page } from "playwright";
import { createServer } from "vite-plus";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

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

/** Opens the lab with nothing remembered. Requests to other websites fail the test. */
async function openLab(onFinished: (cleanUp: () => Promise<void>) => void) {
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
  await page.goto(url);
  const demo: FrameLocator = page.frameLocator("iframe");
  const press = (name: string): Promise<void> =>
    page.getByRole("button", { name, exact: true }).click();
  /** What the lab says about the demo, such as `connected / account`. */
  const says = (text: string): Promise<void> =>
    page.locator(".stage footer").filter({ hasText: text }).waitFor();
  return { page, demo, press, says };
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
    await demo.getByRole("button", { name: "Review transfer" }).click();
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
    await demo.getByRole("button", { name: "Switch network to review" }).waitFor();
    await demo.getByRole("button", { name: "Switch to Ethereum" }).click();
    await says("connected / form");
    await demo.getByRole("button", { name: "Review transfer" }).waitFor();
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
