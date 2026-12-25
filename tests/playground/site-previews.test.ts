import type { BrowserContext, Locator, Page } from "playwright";
import { beforeAll, describe, expect, test } from "vite-plus/test";
import { auditOf, type Extension, visit } from "./site.ts";

/** What the page notices about its previews. */
type Notes = {
  /** Each height that a preview had, from the first paint on. */
  heights: Record<string, number[]>;
  /** What a policy of `style-src 'self'` would have blocked. */
  blocked: string[];
};
declare global {
  interface Window {
    previewNotes?: Notes;
  }
}

/** Runs in the page before its scripts. */
function takeNotes(): void {
  const notes: Notes = { heights: {}, blocked: [] };
  window.previewNotes = notes;
  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const name = target.closest<HTMLElement>("[data-preview]")?.dataset.preview ?? "";
      const height = Math.round(target.getBoundingClientRect().height);
      const heights = (notes.heights[name] ??= []);
      if (heights.at(-1) !== height) heights.push(height);
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    for (const live of document.querySelectorAll(".preview-live")) sizes.observe(live);
  });
  document.addEventListener("securitypolicyviolation", ({ target, violatedDirective }) => {
    if (!(target instanceof Element)) return;
    // The dev server adds the stylesheets of the site this way. A build links them.
    const isOurs = target instanceof HTMLStyleElement && target.dataset.viteDevId === undefined;
    if (isOurs || target.closest(".preview-live"))
      notes.blocked.push(`${violatedDirective}: ${target.outerHTML.slice(0, 200)}`);
  });
}

/** Has the browser report what the strictest policy for styles would block. */
async function watch(context: BrowserContext): Promise<void> {
  await context.addInitScript(takeNotes);
  await context.route("**/docs/**", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const headers = {
      ...response.headers(),
      "content-security-policy-report-only": "style-src 'self'",
    };
    return route.fulfill({ response, headers });
  });
}

/** The layout of the docs adds styles of its own, on a page without a preview too. */
let blockedAnyway: readonly string[] = [];
beforeAll(async () => {
  const cleanUps: (() => Promise<void>)[] = [];
  const { page } = await visit("/docs/learn/architecture", {
    onFinished: (cleanUp) => cleanUps.push(cleanUp),
    prepare: watch,
  });
  expect(await page.locator("[data-preview]").count()).toBe(0);
  blockedAnyway = (await page.evaluate(() => window.previewNotes))?.blocked ?? [];
  for (const cleanUp of cleanUps) await cleanUp();
  // As long as a busy runner may take for a page.
}, 60_000);

const SCREENS = [
  { screen: "a desktop, light", width: 1280, height: 900, colorScheme: "light" },
  { screen: "a phone, dark", width: 320, height: 720, colorScheme: "dark" },
] as const;
type Screen = (typeof SCREENS)[number];

type Opening = {
  onTestFinished: (check: () => Promise<void>) => void;
  extensions?: readonly Extension[];
};

/**
 * Opens the page of a preview. However the test leaves it, the preview has kept its height, passes
 * axe, and asked nobody for anything.
 */
async function open(
  { width, height, colorScheme }: Screen,
  path: string,
  name: string,
  { onTestFinished, extensions = [] }: Opening,
): Promise<{ page: Page; demo: Locator }> {
  const { page, asked } = await visit(`/docs/${path}`, {
    onFinished: onTestFinished,
    extensions,
    prepare: watch,
    options: { viewport: { width, height }, colorScheme },
  });
  const root = `[data-preview="${name}"]`;
  // Runs before the page closes, because the last one to sign up goes first.
  onTestFinished(async () => {
    expect(await auditOf(page, root)).toEqual([]);
    const notes = await page.evaluate(() => window.previewNotes);
    expect(notes?.blocked.filter((one) => !blockedAnyway.includes(one))).toEqual([]);
    const heights = notes?.heights[name] ?? [];
    // It never outgrows the room that it had before it loaded.
    expect(Math.max(...heights)).toBe(heights[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(asked).toEqual([]);
  });
  return { page, demo: page.locator(root) };
}

const slot = (root: Page | Locator, name: string): Locator => root.locator(`[data-slot="${name}"]`);
/** The code of the page that the preview shows. */
const codeOf = (demo: Locator): Promise<string | null> => demo.locator("pre").first().textContent();

async function openHostile(
  screen: Screen,
  name: string,
  onTestFinished: Opening["onTestFinished"],
): Promise<{ demo: Locator; isIn: (state: string) => Promise<void> }> {
  const { demo } = await open(screen, "learn/testing-and-dev-wallet", "hostile-wallets", {
    onTestFinished,
  });
  // It starts with the first one.
  if (name !== "Hung") await demo.getByRole("radio", { name }).check();
  const isIn = (state: string): Promise<void> =>
    demo.locator(`[data-slot="connect-button"][data-state="${state}"]`).waitFor();
  return { demo, isIn };
}

describe.concurrent.each(SCREENS)("on $screen", (screen) => {
  test.for(["vite", "nextjs", "tanstack-start", "shadcn"])(
    "the result of the quick start for %s connects",
    async (name, { onTestFinished }) => {
      const id = name === "shadcn" ? "quick-start-network" : "quick-start";
      const { page, demo } = await open(screen, `quick-start/${name}`, id, { onTestFinished });
      expect(await codeOf(demo)).toContain("<ConnectButton />");
      await slot(demo, "connect-button").click();
      await page.getByRole("dialog").getByRole("button", { name: "Sandbox Browser" }).click();
      await demo.locator('[data-slot="connect-button"][data-state="connected"]').waitFor();
      await page.getByRole("dialog").waitFor({ state: "detached" });
    },
  );

  test("an extension that announces itself late is listed once", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/wallets-and-discovery", "discovery", {
      onTestFinished,
      // One that the visitor has, which is none of the preview's business.
      extensions: [{ name: "Visitor Wallet", rdns: "com.example.visitor", allFrames: true }],
    });
    expect(await codeOf(demo)).toContain("useWallets()");
    const rows = slot(demo, "wallet-name");
    await rows.getByText("Late Extension").waitFor();
    expect(await rows.allTextContents()).toEqual([
      "Late Extension",
      "Sandbox Browser",
      "Scan QR code",
    ]);
    await demo.getByRole("radio", { name: "Same as configured" }).check();
    await demo.getByRole("status").getByText("one row").waitFor();
    expect(await rows.allTextContents()).toEqual(["Sandbox Browser", "Scan QR code"]);
  });

  test("a Wallet is under the group that its metadata names", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/wallets-and-discovery", "discovery", {
      onTestFinished,
    });
    await demo.getByRole("radio", { name: "hardware" }).check();
    await demo
      .getByRole("group", { name: "Hardware" })
      .getByRole("button", { name: "Sandbox Browser" })
      .waitFor();
    await slot(demo, "wallet-name").getByText("Late Extension").waitFor();
  });

  test("Wallet State goes to each of its four states", async ({ onTestFinished }) => {
    const { page, demo } = await open(screen, "learn/connection-flow", "wallet-state", {
      onTestFinished,
    });
    expect(await codeOf(demo)).toContain('case "unsupported-chain"');
    const option = (name: string): Locator => demo.getByRole("radio", { name, exact: true });
    const isIn = async (state: string): Promise<void> => {
      await demo.locator(`[data-slot="connect-button"][data-state="${state}"]`).waitFor();
      await expect.poll(() => option(state).isChecked()).toBe(true);
    };
    await isIn("disconnected");
    for (const state of ["unsupported-chain", "connected", "loading"]) {
      await option(state).click();
      await isIn(state);
    }
    // The deadline of the restore.
    await isIn("disconnected");
    await option("connected").click();
    await isIn("connected");
    await slot(demo, "connect-button").click();
    await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
    await isIn("disconnected");
  });

  test("an attempt on a locked Wallet can be left", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/connection-flow", "connection-attempt", {
      onTestFinished,
    });
    expect(await codeOf(demo)).toContain("useConnectFlow()");
    await slot(demo, "wallet-option").click();
    await slot(demo, "connect-panel").getByText("Still waiting?").waitFor();
    await slot(demo, "back").click();
    await slot(demo, "wallet-option").waitFor();
  });

  test("a declined attempt asks the same Wallet again", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/connection-flow", "connection-attempt", {
      onTestFinished,
    });
    await demo.getByRole("radio", { name: "Declined" }).check();
    await slot(demo, "wallet-option").click();
    const declined = demo.locator('[data-slot="connect-panel"][data-error-code="E_USER_REJECTED"]');
    await declined.waitFor();
    await slot(demo, "retry").click();
    await demo.locator('[data-slot="connect-panel"][data-state="pending"]').waitFor();
    await declined.waitFor();
  });

  test("a form keeps what was typed while the network changes", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/connection-flow", "send-form", { onTestFinished });
    expect(await codeOf(demo)).toContain("<NetworkSwitcher chainId=");
    const amount = demo.getByRole("textbox", { name: "Amount" });
    await amount.fill("0.25");
    // It is an example, and sends nothing.
    await amount.press("Enter");
    const notice = demo.getByRole("button", { name: "Switch to Base" });
    await notice.click();
    await notice.waitFor({ state: "detached" });
    await expect.poll(() => demo.getByRole("radio", { name: "Base" }).isChecked()).toBe(true);
    await demo.getByRole("radio", { name: "Ethereum" }).click();
    await notice.waitFor();
    expect(await amount.inputValue()).toBe("0.25");
  });

  test("a scan of the code connects the phone", async ({ onTestFinished }) => {
    const { demo } = await open(screen, "learn/pairing-and-mobile", "pairing", { onTestFinished });
    expect(await codeOf(demo)).toContain("renderQrSvg(encodeQr(uri))");
    await demo.locator('[data-slot="connect-panel"][data-view="qr"]').waitFor();
    await demo.getByRole("button", { name: "Simulate phone scan" }).click();
    await slot(demo, "account-panel").getByText("0x7099…79C8").first().waitFor();
    await demo.getByRole("button", { name: "Disconnect" }).click();
    await demo.locator('[data-slot="connect-panel"][data-view="picker"]').waitFor();
  });

  describe("a Hostile Wallet", () => {
    test("that hangs holds up nothing", async ({ onTestFinished }) => {
      const { demo, isIn } = await openHostile(screen, "Hung", onTestFinished);
      await isIn("loading");
      await isIn("disconnected");
      await slot(demo, "wallet-option").click();
      await isIn("connected");
      await slot(demo, "account-panel").waitFor();
      expect(await demo.getByRole("link", { name: "Lab" }).getAttribute("href")).toBe("/lab");
    });

    test("that is locked says so, and can start over", async ({ onTestFinished }) => {
      const { demo } = await openHostile(screen, "Locked", onTestFinished);
      await slot(demo, "wallet-option").click();
      await slot(demo, "connect-panel").getByText("Still waiting?").waitFor();
      await demo.getByRole("button", { name: "Start over" }).click();
      await slot(demo, "wallet-option").waitFor();
    });

    test("that rejects gets another try", async ({ onTestFinished }) => {
      const { demo } = await openHostile(screen, "Rejecting", onTestFinished);
      await slot(demo, "wallet-option").click();
      await slot(demo, "retry").waitFor();
    });

    test("on a wrong chain is asked to switch", async ({ onTestFinished }) => {
      const { demo, isIn } = await openHostile(screen, "Wrong chain", onTestFinished);
      await slot(demo, "wallet-option").click();
      await isIn("unsupported-chain");
      await slot(demo, "account-panel").waitFor();
      await demo.getByRole("button", { name: "Switch to Ethereum" }).click();
      await isIn("connected");
    });

    test("that is slow appears once it announces itself", async ({ onTestFinished }) => {
      const { demo, isIn } = await openHostile(screen, "Delayed", onTestFinished);
      await demo.locator('[data-slot="connect-panel"][data-view="empty"]').waitFor();
      await slot(demo, "wallet-option").click();
      await isIn("connected");
    });
  });
});
