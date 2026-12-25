import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { type DocsSite, startDocsSite } from "../docs-site.ts";

let docs: DocsSite;
let browser: Browser;
beforeAll(async () => {
  [docs, browser] = await Promise.all([startDocsSite(".vite-test"), chromium.launch()]);
  // The first visit has the dev server compile the whole app. That is not for a test to wait for.
  const page = await open("/docs/reference/react", 80_000);
  await page.close();
}, 90_000);
afterAll(() => Promise.all([docs.close(), browser.close()]));

async function open(path: string, timeout = 20_000): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(timeout);
  await page.goto(new URL(path, docs.url).href);
  // Hydrated once a control answers.
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("figure") ?? {}).some((key) => key.startsWith("__react")),
  );
  return page;
}

const blockWith = (page: Page, text: string): Locator =>
  page.locator("figure.shiki", { hasText: text }).first();

/** Hovers a name in a code block, and reads the type that pops up. */
async function typeOf(page: Page, block: Locator, name: string, nth = 0): Promise<string> {
  await block.getByText(name, { exact: true }).nth(nth).hover();
  return page.locator(".fd-twoslash-popover").innerText();
}

describe.concurrent("types on hover", () => {
  test("a name from another file of the example has its real type", async () => {
    const page = await open("/docs/quick-start/nextjs");
    const providers = blockWith(page, "app/providers.tsx");
    expect(await typeOf(page, providers, "config")).toContain("Config<readonly [");
    await page.close();
  });

  test("a type in a signature shows its definition", async () => {
    const page = await open("/docs/reference/react");
    const signature = blockWith(page, "function useWallet()");
    expect(await typeOf(page, signature, "WalletState")).toContain('status: "unsupported-chain"');
    // What makes the signature compile stays out of sight.
    expect(await signature.locator("pre").textContent()).toBe("function useWallet(): WalletState;");
    await page.close();
  });
});

const styleOf = (line: Locator) =>
  line.evaluate((element) => {
    const { opacity, filter, transitionDuration } = getComputedStyle(element);
    return { opacity, filter, transitionDuration };
  });

// Not concurrent: `expect.poll` has to know which test it is in.
describe("focus", () => {
  test("dims the setup around the point, until the reader turns to the block", async () => {
    const page = await open("/docs/learn/testing-and-dev-wallet");
    const block = blockWith(page, "devWallet()");
    const setup = block.locator(".line", { hasText: "chains: [foundry]" });
    const point = block.locator(".line", { hasText: "devWallet()]" });
    await expect.poll(() => styleOf(setup)).toMatchObject({ opacity: "0.42", filter: "none" });
    expect(await styleOf(point)).toMatchObject({ opacity: "1", filter: "none" });

    await block.hover();
    await expect.poll(() => styleOf(setup)).toMatchObject({ opacity: "1" });
    await page.mouse.move(0, 0);
    await expect.poll(() => styleOf(setup)).toMatchObject({ opacity: "0.42" });
    await block.locator("[tabindex='0']").first().focus();
    await expect.poll(() => styleOf(setup)).toMatchObject({ opacity: "1" });

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await styleOf(setup)).transitionDuration).toBe("0s");
    await page.close();
  });
});

describe.concurrent("a long signature", () => {
  test("shows its first line, and the rest on request", async () => {
    const page = await open("/docs/reference/core");
    const block = blockWith(page, "type WalletState =");
    const visibleLines = async () =>
      (await block.locator(".line:visible").allTextContents()).map((line) => line.trimEnd());
    expect(await visibleLines()).toEqual(["type WalletState ="]);

    const toggle = page.getByRole("button", { name: "Show full type" }).first();
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    await toggle.click();
    const lines = await visibleLines();
    expect(lines).toHaveLength(19);
    expect(lines).toContain('      status: "unsupported-chain";');

    await page.getByRole("button", { name: "Hide full type" }).click();
    expect(await visibleLines()).toEqual(["type WalletState ="]);
    await page.close();
  });

  test("starts at ten lines", async () => {
    const page = await open("/docs/reference/react");
    const togglesAfter = (declaration: string) =>
      blockWith(page, declaration)
        .locator("xpath=..")
        .getByRole("button", { name: /full type/ });
    // Ten lines, and seven.
    expect(await togglesAfter("type ConnectDialog = {").count()).toBe(1);
    expect(await blockWith(page, "type ConnectFlow = {").locator(".line:visible").count()).toBe(7);
    await page.close();
  });
});
