import axe, { type AxeResults, type RunOptions } from "axe-core";
import {
  type Browser,
  type BrowserContextOptions,
  chromium,
  type Locator,
  type Page,
} from "playwright";
import { afterAll, beforeAll, describe, expect, inject, test } from "vite-plus/test";

const site = inject("site");
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

/** Opens a page of the site, and waits until it reacts. */
async function open(
  path: string,
  timeout = 20_000,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, ...options });
  page.setDefaultTimeout(timeout);
  await page.goto(new URL(path, site).href);
  // Hydrated once a control answers. A click before that is lost, so it takes another.
  const search = page.getByRole("dialog", { name: "Search" });
  const deadline = Date.now() + timeout;
  while (!(await search.isVisible())) {
    if (Date.now() > deadline) throw new Error(`${path} did not hydrate`);
    await page.keyboard.press("ControlOrMeta+k");
    await page.waitForTimeout(100);
  }
  await page.keyboard.press("Escape");
  await search.waitFor({ state: "hidden" });
  return page;
}

const blockWith = (page: Page, text: string): Locator =>
  page.locator("figure.shiki", { hasText: text }).first();

/** Hovers a name in a code block, and reads the type that pops up. */
async function typeOf(page: Page, block: Locator, name: string): Promise<string> {
  await block.getByText(name, { exact: true }).first().hover();
  return popupOf(page).innerText();
}

const popupOf = (page: Page): Locator => page.getByRole("dialog", { name: "Type information" });

const isFocused = (control: Locator): Promise<boolean> =>
  control.evaluate((element) => element === document.activeElement);

/** What axe has against the part of the page that `selector` matches, by all rules or only some. */
async function violations(
  page: Page,
  selector: string,
  options: RunOptions = {},
): Promise<string[]> {
  await page.evaluate(axe.source);
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map(({ finished }) => finished)),
  );
  const { violations: found } = await page.evaluate<AxeResults>(
    `axe.run(${JSON.stringify(selector)}, ${JSON.stringify(options)})`,
  );
  return found.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html}`));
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

describe.concurrent("the popup of a type", () => {
  test.each(["light", "dark"] as const)("is accessible in the %s theme", async (colorScheme) => {
    const page = await open("/docs/reference/react", 20_000, { colorScheme });
    const signature = blockWith(page, "function useWallet()");
    expect(await typeOf(page, signature, "WalletState")).toContain("status");
    const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    expect(isDark).toBe(colorScheme === "dark");
    expect(await violations(page, ".fd-twoslash-popover")).toEqual([]);
    await page.close();
  });

  test("opens from the keyboard, and gives focus back to the name", async () => {
    const page = await open("/docs/reference/react");
    const name = blockWith(page, "function useWallet()").getByRole("button", {
      name: "WalletState",
    });
    // Tab there, because a browser shows no ring for focus that a script moves.
    await name.locator("xpath=preceding::button[1]").focus();
    await page.keyboard.press("Tab");
    expect(await isFocused(name)).toBe(true);
    const outline = await name.evaluate((element) => {
      const { outlineStyle, outlineWidth } = getComputedStyle(element);
      return `${outlineWidth} ${outlineStyle}`;
    });
    expect(outline).toBe("2px solid");

    await page.keyboard.press("Enter");
    const copy = popupOf(page).getByRole("button", { name: /copy/i });
    await copy.waitFor();
    await page.keyboard.press("Tab");
    expect(await isFocused(copy)).toBe(true);
    await page.keyboard.press("Escape");
    await popupOf(page).waitFor({ state: "hidden" });
    expect(await isFocused(name)).toBe(true);
    await page.close();
  });

  test("takes no focus when a mouse only passes", async () => {
    const page = await open("/docs/reference/react");
    await typeOf(page, blockWith(page, "function useWallet()"), "WalletState");
    await page.mouse.move(0, 0);
    await popupOf(page).waitFor({ state: "hidden" });
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
    await page.close();
  });

  test("fits a short phone, and scrolls to its end", async () => {
    const viewport = { width: 360, height: 420 };
    const page = await open("/docs/reference/react", 20_000, { viewport, hasTouch: true });
    const name = blockWith(page, "function useWallet()").getByRole("button", {
      name: "WalletState",
    });
    await name.evaluate((element) => element.scrollIntoView({ block: "center" }));
    await name.tap();
    const popup = popupOf(page);
    await popup.waitFor();
    const { x, y, width, height } = (await popup.boundingBox())!;
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(viewport.width);
    expect(y + height).toBeLessThanOrEqual(viewport.height);
    const end = popup.getByText("unsupported-chain");
    await end.scrollIntoViewIfNeeded();
    const last = await end.boundingBox();
    expect(last && last.y + last.height).toBeLessThanOrEqual(y + height);
    await page.close();
  });
});

describe.concurrent("the colors of code", () => {
  const pages = [
    "learn/testing-and-dev-wallet",
    "learn/connection-flow",
    "guides/sign-in-with-ethereum",
    "reference/react",
  ];
  const themes = ["light", "dark"] as const;
  test.each(pages.flatMap((path) => themes.map((theme) => [path, theme] as const)))(
    "can be read on %s in the %s theme",
    async (path, colorScheme) => {
      const page = await open(`/docs/${path}`, 20_000, { colorScheme });
      // A busy runner takes a while to draw it.
      await page.locator("figure.shiki").first().waitFor();
      expect(await violations(page, "figure.shiki", { runOnly: ["color-contrast"] })).toEqual([]);
      await page.close();
    },
  );
});

const styleOf = (line: Locator) =>
  line.evaluate((element) => {
    const { filter, opacity, backgroundColor } = getComputedStyle(element);
    const colors = [...element.querySelectorAll("span")].map(
      (name) => getComputedStyle(name).color,
    );
    return { filter, opacity, backgroundColor, colors: new Set(colors).size };
  });

const QUIET = { filter: "none", opacity: "1", colors: 1 };

// Not concurrent: `expect.poll` has to know which test it is in.
describe("focus", () => {
  test.each(["light", "dark"] as const)(
    "quiets the setup around the point in the %s theme, until the reader turns to the block",
    async (colorScheme) => {
      const page = await open("/docs/learn/testing-and-dev-wallet", 20_000, { colorScheme });
      const block = blockWith(page, "devWallet()");
      const setup = block.locator(".line", { hasText: "import { createConfig" });
      const point = block.locator(".line", { hasText: "devWallet()]" });
      await expect.poll(() => styleOf(setup)).toMatchObject(QUIET);
      const [quiet, marked] = await Promise.all([styleOf(setup), styleOf(point)]);
      expect(marked.colors).toBeGreaterThan(1);
      expect(marked.backgroundColor).not.toBe(quiet.backgroundColor);
      expect(await violations(page, ".has-focused")).toEqual([]);

      await setup.hover();
      await expect.poll(async () => (await styleOf(setup)).colors).toBeGreaterThan(1);
      await page.mouse.move(0, 0);
      await expect.poll(() => styleOf(setup)).toMatchObject(QUIET);
      await block.locator("[tabindex='0']").first().focus();
      await expect.poll(async () => (await styleOf(setup)).colors).toBeGreaterThan(1);
      await page.close();
    },
  );

  test("changes at once for a reader who asked for less motion", async () => {
    const page = await open("/docs/learn/testing-and-dev-wallet", 20_000, {
      reducedMotion: "reduce",
    });
    const name = blockWith(page, "devWallet()").locator(".line span").first();
    expect(await name.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe(
      "0s",
    );
    await page.close();
  });
});

describe.concurrent("a long signature", () => {
  test("shows its first line, and the rest on request", async () => {
    const page = await open("/docs/reference/core");
    const block = blockWith(page, "type WalletState =");
    const visibleLines = async () =>
      (await block.locator(".line:visible").allTextContents()).map((line) => line.trimEnd());
    // A busy runner takes a while to draw it.
    await block.locator(".line:visible").first().waitFor();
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
