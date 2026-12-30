import type { BrowserContextOptions, Locator, Page } from "playwright";
import { describe, expect, inject, test } from "vite-plus/test";
import { auditOf, newPage } from "./site.ts";

const site = inject("site");

/** Opens a page of the site, and waits until it reacts. */
async function open(
  path: string,
  timeout = 20_000,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const page = await newPage({ viewport: { width: 1280, height: 900 }, ...options });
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

const isDark = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.classList.contains("dark"));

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
    expect(await isDark(page)).toBe(colorScheme === "dark");
    expect(await auditOf(page, ".fd-twoslash-popover")).toEqual([]);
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
      expect(await isDark(page)).toBe(colorScheme === "dark");
      expect(await auditOf(page, "figure.shiki", { runOnly: ["color-contrast"] })).toEqual([]);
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
      expect(await auditOf(page, ".has-focused")).toEqual([]);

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
    // A busy runner takes a while to draw it, and `count` does not wait.
    await togglesAfter("type ConnectDialog = {").first().waitFor();
    // Ten lines, and seven.
    expect(await togglesAfter("type ConnectDialog = {").count()).toBe(1);
    expect(await blockWith(page, "type ConnectFlow = {").locator(".line:visible").count()).toBe(7);
    await page.close();
  });
});

test.for([
  ["run", "ci", "Run in CI"],
  ["agent", "agent", "Give your coding agent the loop"],
] as const)(
  "an old link to #%s leads to the same task in the Dev Wallet guide",
  async ([old, anchor, heading], { expect: expected, onTestFinished }) => {
    const page = await newPage({ viewport: { width: 1280, height: 900 } });
    onTestFinished(() => page.close());
    await page.goto(new URL(`/docs/guides/test-wallet-flows#${old}`, site).href);
    await page.waitForURL(`**/docs/guides/test-apps-with-dev-wallet#${anchor}`);
    await page.getByRole("heading", { name: heading }).waitFor();
    expected(await page.locator(`#${anchor}`).count()).toBe(1);
  },
);

describe.concurrent("the benchmarks page", () => {
  // The last one is a 640 px window at 200% zoom.
  test.for([
    { width: 1280, height: 900, colorScheme: "light" },
    { width: 1280, height: 900, colorScheme: "dark" },
    { width: 320, height: 640, colorScheme: "dark" },
    { width: 320, height: 450, colorScheme: "light", deviceScaleFactor: 2 },
  ] as const)(
    "fits $width x $height in $colorScheme, with a strict CSP and every setup in reach",
    async ({ width, height, ...options }, { expect: expected, onTestFinished }) => {
      const page = await open("/docs/guides/benchmarks", 20_000, {
        viewport: { width, height },
        ...options,
      });
      onTestFinished(() => page.close());
      const sections = page.locator(".bench, .edge-matrix");
      expected(await sections.count()).toBe(2);
      expected(
        await page.locator(":is(.bench, .edge-matrix):is([style], :has([style]))").count(),
      ).toBe(0);
      // Fumadocs has inline styles of its own, so the policy only starts once they are there.
      await page.evaluate(() => {
        document.addEventListener("securitypolicyviolation", ({ violatedDirective }) => {
          document.documentElement.dataset.violation = violatedDirective;
        });
        const policy = document.createElement("meta");
        policy.httpEquiv = "Content-Security-Policy";
        policy.content = "style-src 'self'";
        document.head.append(policy);
      });
      const chart = page.getByRole("region", { name: "Initial JavaScript" });
      await chart.getByRole("button", { name: "Headless" }).click();
      const readout = chart.getByRole("status");
      await expected
        .poll(() => readout.textContent())
        .toContain("cropskit headless + WalletConnect");
      await chart.getByRole("button", { name: "Off" }).click();
      await expected.poll(() => readout.textContent()).not.toContain("WalletConnect");

      const wide = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll<HTMLElement>(
            ":is(.bench, .edge-matrix), :is(.bench, .edge-matrix) *",
          ),
        ]
          .filter((element) => element.closest("svg, thead, .sr-only") === null)
          .filter(
            ({ scrollWidth, clientWidth }) => clientWidth > 0 && scrollWidth > clientWidth + 1,
          )
          .map(({ tagName, className }) => `${tagName}.${className}`),
      );
      expected(wide).toEqual([]);
      expected(
        await page.evaluate(() => document.documentElement.dataset.violation),
      ).toBeUndefined();
      expected(await auditOf(page, ".bench")).toEqual([]);
      expected(await auditOf(page, ".edge-matrix")).toEqual([]);
    },
  );

  test("leads from a failure mode to its scenario in the lab", async ({
    expect: expected,
    onTestFinished,
  }) => {
    const page = await open("/docs/guides/benchmarks#edge-cases");
    onTestFinished(() => page.close());
    const rows = page.locator(".edge-matrix tbody tr");
    expected(await rows.count()).toBe(8);
    // Side by side on a desktop, where the column of the docs is narrow.
    const cells = await rows.first().locator("td").all();
    const tops = await Promise.all(cells.map(async (cell) => (await cell.boundingBox())?.y));
    expected(new Set(tops).size).toBe(1);
    await rows.first().getByRole("link", { name: "Ghost" }).click();
    await page.waitForURL("**/lab?scenario=ghost");
    await page.getByRole("heading", { name: "Ghost reconnect", exact: true }).waitFor();
  });
});
