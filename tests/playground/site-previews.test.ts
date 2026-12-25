import type { BrowserContext, Locator, Page } from "playwright";
import { beforeAll, describe, type ExpectStatic, test } from "vite-plus/test";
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
  blockedAnyway = (await page.evaluate(() => window.previewNotes))?.blocked ?? [];
  for (const cleanUp of cleanUps) await cleanUp();
  // As long as a busy runner may take for a page.
}, 60_000);

const SCREENS = [
  { screen: "a desktop, light", width: 1280, height: 900, colorScheme: "light" },
  { screen: "a narrow phone, dark", width: 320, height: 720, colorScheme: "dark" },
  { screen: "a phone with touch", width: 390, height: 844, colorScheme: "light", hasTouch: true },
  { screen: "a tablet with touch", width: 768, height: 1024, colorScheme: "dark", hasTouch: true },
] as const;
type Screen = (typeof SCREENS)[number] & { hasTouch?: boolean };

type Opening = {
  expect: ExpectStatic;
  onTestFinished: (check: () => Promise<void>) => void;
};

/**
 * Opens the page of a preview. However the test leaves it, the preview has kept its height, passes
 * axe, and asked nobody for anything.
 */
async function open(
  { width, height, colorScheme, hasTouch = false }: Screen,
  path: string,
  name: string,
  { expect, onTestFinished }: Opening,
  extensions: readonly Extension[] = [],
): Promise<{ page: Page; demo: Locator }> {
  const { page, asked } = await visit(`/docs/${path}`, {
    onFinished: onTestFinished,
    extensions,
    prepare: watch,
    options: {
      viewport: { width, height },
      colorScheme,
      hasTouch,
      // Each view gets its full height at once, however soon the test moves on.
      reducedMotion: "reduce",
    },
  });
  const root = `[data-preview="${name}"]`;
  // Runs before the page closes, because the last one to sign up goes first.
  onTestFinished(async () => {
    // The last click can leave the pointer on a word of the code, which then shows its type.
    await page.mouse.move(0, 0);
    await expect.poll(() => page.locator(".fd-twoslash-popover").count()).toBe(0);
    expect(await auditOf(page, root)).toEqual([]);
    const notes = await page.evaluate(() => window.previewNotes);
    expect(notes?.blocked.filter((one) => !blockedAnyway.includes(one))).toEqual([]);
    const heights = notes?.heights[name] ?? [];
    // It never outgrows the room that it had before it loaded.
    expect(Math.max(...heights)).toBe(heights[0]);
    // Less than the window where the site keeps room for a scrollbar.
    const content = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(content).toBeLessThanOrEqual(width);
    expect(asked).toEqual([]);
  });
  return { page, demo: page.locator(root) };
}

const slot = (root: Page | Locator, name: string): Locator => root.locator(`[data-slot="${name}"]`);
/** Waits for the name of the account, and for the portrait that takes the place of its Blockie. */
async function showsName(surface: Locator): Promise<void> {
  await surface.getByText("vitalik.eth").first().waitFor();
  await surface.locator('[data-slot="avatar"] img[src^="data:image/webp"]').first().waitFor();
}
const readJson = async (json: Locator | undefined): Promise<unknown> =>
  JSON.parse((await json?.textContent()) ?? "");
/** The code of the page that the preview shows. */
const codeOf = (demo: Locator): Promise<string | null> =>
  demo.locator("figure pre").first().textContent();

async function openHostile(
  screen: Screen,
  name: string,
  context: Opening,
): Promise<{ demo: Locator; isIn: (state: string) => Promise<void> }> {
  const { demo } = await open(screen, "learn/testing-and-dev-wallet", "hostile-wallets", context);
  // It starts with the first one.
  if (name !== "Hung") await demo.getByRole("radio", { name }).check();
  const isIn = (state: string): Promise<void> =>
    demo.locator(`[data-slot="connect-button"][data-state="${state}"]`).waitFor();
  return { demo, isIn };
}

describe.concurrent.each(SCREENS)("on $screen", (screen) => {
  test.for(["vite", "nextjs", "tanstack-start", "shadcn"])(
    "the result of the quick start for %s connects",
    async (name, context) => {
      const id = name === "shadcn" ? "quick-start-network" : "quick-start";
      const { page, demo } = await open(screen, `quick-start/${name}`, id, context);
      context.expect(await codeOf(demo)).toContain("<ConnectButton resolveEns />");
      const button = slot(demo, "connect-button");
      await button.click();
      await page.getByRole("dialog").getByRole("button", { name: "Dev Wallet" }).click();
      await showsName(button);
      await page.getByRole("dialog").waitFor({ state: "detached" });
    },
  );

  test("an extension that announces itself late is listed once", async (context) => {
    // One that the visitor has, which is none of the preview's business.
    const own = { name: "Visitor Wallet", rdns: "com.example.visitor", allFrames: true };
    const path = "learn/wallets-and-discovery";
    const { demo } = await open(screen, path, "discovery", context, [own]);
    context.expect(await codeOf(demo)).toContain("useWallets()");
    const rows = slot(demo, "wallet-name");
    await rows.getByText("Late Extension").waitFor();
    context.expect(await rows.allTextContents()).toEqual(["Late Extension", "Sandbox Browser"]);
    await demo.getByRole("radio", { name: "Same as configured" }).check();
    await demo.getByRole("status").getByText("one row").waitFor();
    context.expect(await rows.allTextContents()).toEqual(["Sandbox Browser"]);
  });

  test("a late extension connects, and each run waits for its own", async (context) => {
    const { demo } = await open(screen, "learn/wallets-and-discovery", "discovery", context);
    const status = demo.getByRole("status");
    await status.getByText("a row of its own").waitFor();
    await demo.getByRole("radio", { name: "Same as configured" }).check();
    await demo.getByRole("radio", { name: "Unique" }).check();
    // The run before last heard one, and this one has not yet.
    context.expect(await status.textContent()).toBe("An extension is about to announce itself.");
    await demo.getByRole("button", { name: "Late Extension" }).click();
    await slot(demo, "account-panel").waitFor();
    await demo.getByRole("button", { name: "Disconnect" }).click();
    await slot(demo, "wallet-option").first().waitFor();
  });

  test("a Wallet is under the group that its metadata names", async (context) => {
    const { demo } = await open(screen, "learn/wallets-and-discovery", "wallet-group", context);
    context.expect(await codeOf(demo)).toContain('{ group: "installed" }');
    for (const [id, heading] of Object.entries({ social: "Sign in with", hardware: "Hardware" })) {
      await demo.getByRole("radio", { name: id }).check();
      const group = demo.getByRole("group", { name: heading });
      await group.getByRole("button", { name: "Sandbox Browser" }).waitFor();
    }
    await slot(demo, "pairing-option").click();
    await demo.getByRole("button", { name: "Simulate phone scan" }).waitFor();
    await slot(demo, "back").click();
    await demo.getByRole("button", { name: "Sandbox Browser" }).click();
    await slot(demo, "account-panel").waitFor();
  });

  test("Wallet State goes to each of its four states", async (context) => {
    const { page, demo } = await open(screen, "learn/connection-flow", "wallet-state", context);
    context.expect(await codeOf(demo)).toContain('case "unsupported-chain"');
    const option = (name: string): Locator => demo.getByRole("radio", { name, exact: true });
    const isIn = async (state: string): Promise<void> => {
      await demo.locator(`[data-slot="connect-button"][data-state="${state}"]`).waitFor();
      await context.expect.poll(() => option(state).isChecked()).toBe(true);
    };
    await isIn("disconnected");
    // A keyboard keeps its place while the app starts over.
    await option("disconnected").focus();
    await page.keyboard.press("ArrowLeft");
    await isIn("loading");
    context
      .expect(await option("loading").evaluate((radio) => radio === document.activeElement))
      .toBe(true);
    await isIn("disconnected");
    for (const state of ["unsupported-chain", "connected", "loading"]) {
      await option(state).click();
      await isIn(state);
      if (state !== "loading") await showsName(slot(demo, "connect-button"));
    }
    // The deadline of the restore.
    await isIn("disconnected");
    await option("connected").click();
    await isIn("connected");
    await slot(demo, "connect-button").click();
    await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
    await isIn("disconnected");
    // The button changes some frames before the dialog is gone.
    await demo.getByRole("dialog").waitFor({ state: "detached" });
  });

  test("an attempt on a locked Wallet can be left", async (context) => {
    const { demo } = await open(screen, "learn/connection-flow", "connection-attempt", context);
    context.expect(await codeOf(demo)).toContain("useConnectFlow()");
    await slot(demo, "wallet-option").click();
    await slot(demo, "connect-panel").getByText("Still waiting?").waitFor();
    await slot(demo, "back").click();
    await slot(demo, "wallet-option").waitFor();
  });

  test("a declined attempt asks the same Wallet again", async (context) => {
    const { demo } = await open(screen, "learn/connection-flow", "connection-attempt", context);
    await demo.getByRole("radio", { name: "Declined" }).check();
    await slot(demo, "wallet-option").click();
    const declined = demo.locator('[data-slot="connect-panel"][data-error-code="E_USER_REJECTED"]');
    await declined.waitFor();
    await slot(demo, "retry").click();
    await demo.locator('[data-slot="connect-panel"][data-state="pending"]').waitFor();
    await declined.waitFor();
  });

  test("a form keeps what was typed while the network changes", async (context) => {
    const { demo } = await open(screen, "learn/connection-flow", "send-form", context);
    context.expect(await codeOf(demo)).toContain("<NetworkSwitcher chainId=");
    const amount = demo.getByRole("textbox", { name: "Amount" });
    await amount.fill("0.25");
    // It is an example, and sends nothing.
    await amount.press("Enter");
    const notice = demo.getByRole("button", { name: "Switch to Base" });
    await notice.click();
    // The button says something else while the Wallet asks its user.
    await demo.getByText("Connected to Base").waitFor({ state: "attached" });
    context.expect(await demo.getByRole("radio", { name: "Base" }).isChecked()).toBe(true);
    await demo.getByRole("radio", { name: "Ethereum" }).click();
    await notice.waitFor();
    context.expect(await amount.inputValue()).toBe("0.25");
  });

  test("a scan of the code connects the phone", async (context) => {
    const { demo } = await open(screen, "learn/pairing-and-mobile", "pairing", context);
    context.expect(await codeOf(demo)).toContain("renderQrSvg(encodeQr(uri))");
    // The code expires, so none is asked for until someone can see it.
    await demo.locator('[data-slot="connect-panel"][data-view="picker"]').waitFor();
    await slot(demo, "connect-panel").scrollIntoViewIfNeeded();
    await demo.locator('[data-slot="connect-panel"][data-view="qr"]').waitFor();
    await demo.getByRole("button", { name: "Simulate phone scan" }).click();
    await slot(demo, "account-panel").getByText("0x7099…79C8").first().waitFor();
    await demo.getByRole("button", { name: "Disconnect" }).click();
    await demo.locator('[data-slot="connect-panel"][data-view="picker"]').waitFor();
  });

  describe("a Hostile Wallet", () => {
    test("that hangs holds up nothing", async (context) => {
      const { demo, isIn } = await openHostile(screen, "Hung", context);
      await isIn("loading");
      await isIn("disconnected");
      await slot(demo, "wallet-option").click();
      await isIn("connected");
      await slot(demo, "account-panel").waitFor();
      context
        .expect(await demo.getByRole("link", { name: "Lab" }).getAttribute("href"))
        .toBe("/lab");
    });

    test("that is locked says so, and can start over", async (context) => {
      const { demo } = await openHostile(screen, "Locked", context);
      await slot(demo, "wallet-option").click();
      await slot(demo, "connect-panel").getByText("Still waiting?").waitFor();
      await demo.getByRole("button", { name: "Start over" }).click();
      await slot(demo, "wallet-option").waitFor();
    });

    test("that rejects gets another try", async (context) => {
      const { demo } = await openHostile(screen, "Rejecting", context);
      await slot(demo, "wallet-option").click();
      await slot(demo, "retry").waitFor();
    });

    test("on a wrong chain is asked to switch", async (context) => {
      const { demo, isIn } = await openHostile(screen, "Wrong chain", context);
      await slot(demo, "wallet-option").click();
      await isIn("unsupported-chain");
      await slot(demo, "account-panel").waitFor();
      await demo.getByRole("button", { name: "Switch to Ethereum" }).click();
      await isIn("connected");
    });

    test("that is slow appears once it announces itself", async (context) => {
      const { demo, isIn } = await openHostile(screen, "Delayed", context);
      await demo.locator('[data-slot="connect-panel"][data-view="empty"]').waitFor();
      await slot(demo, "wallet-option").click();
      await isIn("connected");
    });

    test("that is gone leaves nobody listening for extensions", async (context) => {
      const { demo } = await openHostile(screen, "Delayed", context);
      for (const name of ["Locked", "Delayed", "Locked", "Delayed", "Locked"])
        await demo.getByRole("radio", { name }).check();
      await slot(demo, "wallet-option").waitFor();
      // The visitor turns an extension on. `wagmi` listens to each that it hears of.
      const listeners = await demo.evaluate(async () => {
        const heard: string[] = [];
        const provider = {
          on: (event: string) => void heard.push(event),
          removeListener: () => undefined,
          request: async () => [],
        };
        const info = { uuid: crypto.randomUUID(), name: "Visitor", icon: "", rdns: "com.example" };
        const detail = Object.freeze({ info, provider });
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
        await new Promise((resolve) => setTimeout(resolve, 100));
        return heard;
      });
      context.expect(listeners).toEqual([]);
    });
  });

  test("tokens on a section reach its dialogs through portalContainer", async (context) => {
    const { page, demo } = await open(screen, "guides/customize-ui", "customizer", context);
    const trigger = demo.getByRole("button", { name: "Connect wallet" });
    const styleOf = (property: string): Promise<string> =>
      trigger.evaluate((button, name) => getComputedStyle(button).getPropertyValue(name), property);
    // Someone who is connected is there as well, on a phone as the button alone.
    await demo.getByText("vitalik.eth").first().waitFor();
    context.expect(await slot(demo, "account-panel").isVisible()).toBe(screen.width >= 640);
    // It starts with the tokens that the page has.
    const css = demo.locator(".preview-readout pre");
    context
      .expect(await page.locator("figure pre").allTextContents())
      .toContain(await css.textContent());
    await demo.getByRole("radio", { name: "Light" }).check();
    await context.expect.poll(() => styleOf("background-color")).toBe("rgb(9, 100, 80)");
    await demo.getByRole("radio", { name: "Rose" }).check();
    await context.expect.poll(() => styleOf("background-color")).toBe("rgb(176, 31, 85)");
    await demo.getByRole("radio", { name: "Dark" }).check();
    await context.expect.poll(() => styleOf("background-color")).toBe("rgb(255, 157, 187)");
    await demo.getByRole("radio", { name: "Round" }).check();
    context.expect(await styleOf("border-radius")).toBe("16px");
    await demo.getByRole("radio", { name: "Sharp" }).check();
    context.expect(await styleOf("border-radius")).toBe("0px");
    context.expect(await css.textContent()).toBe(`.checkout {
  --cropskit-primary: light-dark(#b01f55, #ff9dbb);
  --cropskit-primary-foreground: light-dark(#ffffff, #3a0a1e);
  --cropskit-radius: 0px;
}`);

    const dialog = page.getByRole("dialog");
    await trigger.click();
    await slot(demo, "connect-modal").waitFor();
    await dialog.getByRole("button", { name: "Close" }).click();
    await dialog.waitFor({ state: "detached" });
    await demo.getByRole("checkbox", { name: "portalContainer" }).uncheck();
    await trigger.click();
    await dialog.waitFor();
    context.expect(await slot(demo, "connect-modal").count()).toBe(0);
    await dialog.getByRole("button", { name: "Close" }).click();
    await dialog.waitFor({ state: "detached" });
  });

  test("the selectors of a spec follow what a Hostile Wallet does", async (context) => {
    const path = "guides/run-agent-and-hostile-wallet-tests";
    const { page, demo } = await open(screen, path, "dom-inspector", context);
    context.expect(await codeOf(demo)).toContain('"data-error-code", "E_USER_REJECTED"');
    const selectors = async (): Promise<string[]> =>
      ((await demo.locator(".preview-readout pre").textContent()) ?? "").split("\n");
    await demo.getByRole("radio", { name: "Rejecting" }).check();
    await slot(demo, "wallet-option").click();
    await context.expect
      .poll(selectors)
      .toContain(
        '[data-slot="connect-panel"][data-state="failed"][data-view="error"][data-error-code="E_USER_REJECTED"]',
      );
    // Each one is what a spec could wait for.
    for (const selector of await selectors())
      context.expect(await page.locator(selector).count(), selector).toBe(1);

    await demo.getByRole("radio", { name: "Wrong chain" }).check();
    await slot(demo, "wallet-option").click();
    await context.expect
      .poll(selectors)
      .toContain('[data-slot="connect-button"][data-state="unsupported-chain"]');
    await slot(demo, "account-panel").waitFor();
  });

  test("ConnectButton follows its props", async (context) => {
    const { page, demo } = await open(screen, "reference/ui", "connect-button", context);
    context.expect(await codeOf(demo)).toContain("<ConnectButton resolveEns showBalance />");
    const button = slot(demo, "connect-button");
    await button.getByText("vitalik.eth").waitFor();
    await demo.getByRole("checkbox", { name: "resolveEns" }).uncheck();
    await button.getByText("0xd8dA…6045").waitFor();
    const account = page.getByRole("dialog");
    await button.click();
    await account.getByText("0.00414 ETH").waitFor();
    await account.getByRole("button", { name: "Close" }).click();
    await account.waitFor({ state: "detached" });
    await demo.getByRole("checkbox", { name: "showBalance" }).uncheck();
    await button.click();
    await account.getByRole("button", { name: "Disconnect" }).waitFor();
    context.expect(await account.getByText(/ ETH$/).count()).toBe(0);
    await account.getByRole("button", { name: "Close" }).click();
    await account.waitFor({ state: "detached" });
  });

  test("the panels get a close button from onClose", async (context) => {
    const { demo } = await open(screen, "reference/ui", "panels", context);
    const code = await codeOf(demo);
    context.expect(code).toContain("<ConnectPanel dialog={dialog} />");
    context.expect(code).toContain("<AccountPanel resolveEns />");
    const close = demo.getByRole("button", { name: "Close" });
    await slot(demo, "wallet-option").first().waitFor();
    context.expect(await close.count()).toBe(0);
    await demo.getByRole("checkbox", { name: "onClose" }).check();
    await close.click();
    await slot(demo, "connect-panel").waitFor({ state: "detached" });
    await demo.getByRole("button", { name: "Open the panel" }).click();
    await slot(demo, "pairing-option").click();
    await demo.getByRole("button", { name: "Simulate phone scan" }).waitFor();
    await slot(demo, "back").click();
    await demo.getByRole("button", { name: "Dev Wallet" }).click();
    await showsName(slot(demo, "account-panel"));
    await close.click();
    await slot(demo, "account-panel").waitFor({ state: "detached" });
    await demo.getByRole("button", { name: "Open the panel" }).click();
    await slot(demo, "account-panel").waitFor();
  });

  test("a Blockie belongs to its address", async (context) => {
    const { demo } = await open(screen, "reference/ui", "blockie", context);
    context.expect(await codeOf(demo)).toContain("<Blockie address={address} />");
    const drawing = (): Promise<string> => demo.locator(".avatar").innerHTML();
    const first = await drawing();
    await demo.getByRole("radio", { name: "0x7099…79C8" }).check();
    const second = await drawing();
    context.expect(second).not.toBe(first);
    await demo.getByRole("radio", { name: "0xd8dA…6045" }).check();
    context.expect(await drawing()).toBe(first);
  });

  test("NetworkSwitcher is there for a mismatch only, or lists all", async (context) => {
    const { demo } = await open(screen, "reference/ui", "network-switcher", context);
    context.expect(await codeOf(demo)).toContain("<NetworkSwitcher chainId={base.id} />");
    const notice = demo.getByRole("button", { name: "Switch to Base" });
    const switcher = slot(demo, "network-switcher");
    await notice.waitFor();
    await demo.getByRole("radio", { name: "Base", exact: true }).click();
    await switcher.waitFor({ state: "detached" });
    await demo.getByRole("radio", { name: "999999" }).click();
    await switcher.getByText("Unsupported network").waitFor();
    await demo.getByRole("radio", { name: "not set" }).check();
    await switcher.getByRole("button", { name: "Base" }).click();
    for (const name of ["Base", "Sepolia", "Ethereum"]) {
      if (name !== "Base") await switcher.getByRole("button", { name }).click();
      await switcher.locator('[aria-current="true"]').getByText(name).waitFor();
      context.expect(await demo.getByRole("radio", { name, exact: true }).isChecked()).toBe(true);
    }
  });

  test("the map of slots shows where each one is", async (context) => {
    const { page, demo } = await open(screen, "reference/ui/styles", "surface-map", context);
    context.expect(await codeOf(demo)).toContain('[data-slot="title"]');
    const outlined = demo.locator("[data-outlined]");
    const readout = demo.locator(".preview-readout pre");
    // The two in the browser. The phone is a `pairing-option`.
    await context.expect.poll(() => outlined.allTextContents()).toHaveLength(2);
    // On a phone the slots are one row, which starts at the one that is chosen. The page stays put.
    const chosen = demo.getByRole("radio", { name: "wallet-option", exact: true });
    context
      .expect(
        await chosen.evaluate((radio) => {
          const row = radio.closest(".choice > div")?.getBoundingClientRect();
          const { left, right } = radio.getBoundingClientRect();
          return row !== undefined && row.left <= left && right <= row.right;
        }),
      )
      .toBe(true);
    context.expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Focus looks like focus, on an outlined element too.
    await outlined.first().focus();
    await page.keyboard.press("Tab");
    context
      .expect(await outlined.nth(1).evaluate((one) => getComputedStyle(one).outlineStyle))
      .toBe("solid");
    await demo.getByRole("radio", { name: "title", exact: true }).check();
    await context.expect.poll(() => outlined.allTextContents()).toEqual(["Connect wallet"]);

    // What is on the map follows the app.
    context.expect(await demo.getByRole("radio", { name: "disconnect" }).count()).toBe(0);
    await demo.getByRole("button", { name: "Dev Wallet" }).click();
    await showsName(slot(demo, "connect-button"));
    await showsName(slot(demo, "account-panel"));
    await demo.getByRole("radio", { name: "disconnect" }).check();
    await context.expect.poll(() => outlined.allTextContents()).toEqual(["Disconnect"]);
    context
      .expect(await readout.textContent())
      .toBe(
        [
          '[data-slot="connect-button"][data-state="connected"]',
          '[data-slot="account-panel"][data-view="account"]',
        ].join("\n"),
      );
    await slot(demo, "disconnect").click();
    await slot(demo, "pairing-option").click();
    await demo.getByRole("radio", { name: "pairing-qr" }).check();
    await context.expect.poll(() => outlined.count()).toBe(1);
  });

  test("plain buttons run on the hooks alone", async (context) => {
    const { demo } = await open(screen, "reference/react", "wallet-controls", context);
    context.expect(await codeOf(demo)).toContain("function WalletControls");
    const [state, view] = [0, 1].map((index) => demo.locator(".preview-readout pre").nth(index));
    const button = (name: string): Locator =>
      demo.locator(".preview-stage").getByRole("button", { name, exact: true });
    const topOf = async (name: string): Promise<number | undefined> =>
      (await button(name).boundingBox())?.y;
    await button("Connect").scrollIntoViewIfNeeded();
    const top = await topOf("Connect");
    await button("Connect").click();
    context.expect(await readJson(state)).toEqual({ status: "disconnected" });
    context.expect(await readJson(view)).toMatchObject({ name: "picker", linksStatus: "idle" });
    await button("Phone QR (demo)").click();
    await context.expect.poll(() => readJson(view)).toMatchObject({ name: "qr" });
    await button("Back from qr").click();
    await button("Sandbox Browser").click();
    await context.expect
      .poll(() => readJson(view))
      .toEqual({ name: "pending", connector: "Sandbox Browser", delayed: false });
    await button("Disconnect").waitFor();
    context.expect(await readJson(state)).toEqual({
      status: "connected",
      address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
      connector: "Sandbox Browser",
      chain: "Ethereum",
    });
    // The state got shorter, and the button is where the first one was.
    context.expect(await topOf("Disconnect")).toBe(top);
    await button("Disconnect").click();
    await button("Connect").waitFor();
  });
});
