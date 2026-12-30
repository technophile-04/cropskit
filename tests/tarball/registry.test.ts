import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mockChain } from "@cropskit/testing";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { workDir } from "../../scripts/work-dir.ts";
import { bundleExtension, EXTENSION, serve, serveStatic, visit } from "./browser.ts";
import { type Registry, serveRegistry } from "./npm-registry.ts";
import { exec, packAll, pnpm, repo, TARBALLS } from "./pack.ts";

const shadcn = join(repo, "node_modules/.bin/shadcn");
let work: string;
let npm: Registry;
let browser: Browser;
let extension: string;
let phone: string;
let stubborn: string;

/** A phone on a network the app does not know, with one wallet for each way that connecting can go. */
const PHONE = `import { lockedWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)" });
for (const wallet of [
  mockWallet({ name: "Lost Wallet", rdns: "org.example.lost", chainId: 999_999, connectDelayMs: 300 }),
  lockedWallet({ rdns: "org.example.locked" }),
  rejectingWallet({ rdns: "org.example.rejecting" }),
  mockWallet({ name: "Broken Wallet", rdns: "org.example.broken",
    failOnConnect: Object.assign(new Error("Gone"), { code: 4900 }) }),
]) wallet.announce();`;

/** Its user never wants another network, and picks the account in it with `pickAccount`. */
const STUBBORN = `import { mockWallet } from "@cropskit/testing";
const declined = Object.assign(new Error("User rejected the request."), { code: 4001 });
const wallet = mockWallet({ name: "Stubborn", rdns: "org.example.stubborn",
  onSwitchChain: () => Promise.reject(declined) });
wallet.announce();
window.pickAccount = (...accounts) => wallet.emitAccountsChanged(accounts);`;
const OTHER = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;

beforeAll(async () => {
  work = await workDir("registry");
  await Promise.all([packAll(work), exec(shadcn, "build", "--output", join(work, "registry"))]);
  npm = await serveRegistry(work);
  browser = await chromium.launch();
  [extension, phone, stubborn] = await Promise.all([
    bundleExtension(),
    bundleExtension(PHONE),
    bundleExtension(STUBBORN),
  ]);
});
afterAll(async () => {
  // Each is missing if `beforeAll` failed before it got there.
  try {
    npm?.close();
    await browser?.close();
  } finally {
    if (work) await rm(work, { recursive: true, force: true });
  }
});

const apps = new Map<string, Promise<string>>();
/** One app for each style, however many tests visit it. */
function appIn(style: string): Promise<string> {
  const app = apps.get(style) ?? build(style);
  apps.set(style, app);
  return app;
}

/** An app as `shadcn init` leaves it, plus our block, added the way a user adds it. */
async function build(style: string): Promise<string> {
  const app = join(work, style);
  await cp(join(repo, "tests/tarball/fixtures/shadcn"), app, { recursive: true });
  const config = await readFile(join(app, "components.json"), "utf8");
  await writeFile(join(app, "components.json"), config.replace("base-nova", style));
  for (const tarball of TARBALLS) await cp(join(work, tarball), join(app, tarball));
  // The block asks for our packages by name and version.
  await writeFile(join(app, ".npmrc"), `@cropskit:registry=${npm.url}\n`);
  await pnpm(app, "install", "--no-frozen-lockfile");
  await exec(shadcn, "add", join(work, "registry/cropskit-connect.json"), "--yes", "--cwd", app);
  await pnpm(app, "exec", "vite", "build");
  await exec(process.execPath, join(repo, "scripts/check-types.ts"), app);
  return app;
}

const styleOf = (element: Locator, property: string): Promise<string> =>
  element.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

/**
 * Runs in the page: notes what the open dialog or panel says about itself through the DOM contract, each
 * time that changes. Slots of buttons stand for what the user can do next.
 */
const RECORD_DIALOG = `
window.moments = [];
window.addresses = {};
new MutationObserver(() => {
  for (const { dataset } of document.querySelectorAll('[data-slot="connect-button"]'))
    window.addresses[dataset.state] = dataset.address ?? null;
  const modal = document.querySelector('[data-slot="connect-modal"], [data-slot="connect-panel"]');
  if (!modal) return;
  const { view, state, errorCode = "" } = modal.dataset;
  const textOf = (slot) => modal.querySelector('[data-slot="' + slot + '"]')?.textContent;
  const actions = [...modal.querySelectorAll("button[data-slot], a[data-slot]")]
    .map((action) => action.dataset.slot).filter((slot) => !slot.endsWith("close"));
  const names = [...modal.querySelectorAll('[data-slot="wallet-name"]')].map((name) => name.textContent);
  const moment = JSON.stringify([view, state, errorCode, textOf("title"),
    view === "picker" ? names : textOf("status"), actions]);
  if (moment !== window.moments.at(-1)) window.moments.push(moment);
}).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });`;

/** Takes the dialog in `area`, or the panel, through every view. Returns what it showed on the way. */
async function walk(page: Page, area?: string): Promise<string[]> {
  const slot = (name: string): Locator => page.locator(`[data-slot="${name}"]`);
  const on = (view: string): Promise<void> => page.locator(`[data-view="${view}"]`).waitFor();
  const choose = (name: string): Promise<void> =>
    slot("wallet-option").filter({ hasText: name }).click();
  // Wallets remember a prompt that nobody answered. Nothing else is left from an earlier walk.
  await page.reload();
  if (area) await page.locator(area).getByRole("button", { name: "Connect wallet" }).click();
  else await slot("show-links").click();
  await slot("mobile-link").and(page.locator("[data-availability=available]")).waitFor();
  // The link would open an app, and leave the page if there is none.
  await slot("mobile-link").evaluate((link) =>
    link.addEventListener("click", (event) => event.preventDefault()),
  );
  await slot("mobile-link").click();
  await on("fallback");
  await slot("show-qr").click();
  await on("expired");
  await slot("refresh").click();
  await on("qr");
  await slot("back").click();
  await choose("Locked Wallet");
  await on("pending");
  await slot("back").click();
  await choose("Rejecting Wallet");
  await on("error");
  await slot("back").click();
  await choose("Broken Wallet");
  await on("error");
  await slot("back").click();
  await choose("Lost Wallet");
  await slot(area ? "connect-modal" : "connect-panel").waitFor({ state: "detached" });
  return page.evaluate<string[]>("window.moments");
}

describe.concurrent("the shadcn registry", () => {
  test.for(["base-nova", "radix-nova"])(
    "goes through the same states as the kit in a %s app, down to 320px",
    async (style, { onTestFinished }) => {
      // Vite allows one preview of an app at a time, and the other test has it.
      const url = await serveStatic(join(await appIn(style), "dist"), onTestFinished);
      const { page } = await visit(browser, url, phone + RECORD_DIALOG, onTestFinished);
      await page.setViewportSize({ width: 320, height: 640 });
      page.setDefaultTimeout(12_000);
      const seen: Record<string, string[]> = {};
      for (const area of ["header", "main"]) {
        seen[area] = await walk(page, area).catch(async (error: unknown) => {
          const moments = await page.evaluate<string[]>("window.moments");
          throw new Error(`${area} got stuck after\n${moments.join("\n")}`, { cause: error });
        });
        const button = page.locator(area).locator('[data-slot="connect-button"]');
        // An unknown network is a mark alone here, so that the address keeps its place.
        const badge = button.locator('[data-slot="chain-badge"]');
        expect((await badge.boundingBox())?.width, area).toBeLessThan(30);
        expect(await button.getAttribute("data-state"), area).toBe("unsupported-chain");
        expect(await button.getAttribute("data-network-status"), area).toBe("unsupported");
        expect(await button.getAttribute("data-address"), area).toBe(EXTENSION.address);
        expect(await page.evaluate("window.addresses"), area).toMatchObject({
          loading: null,
          disconnected: null,
        });
        expect(await button.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(false);
        await button.click();
        await page.locator('[data-slot="switch-network"]').waitFor();
        await page.locator('[data-slot="disconnect"]').click();
        await page.locator('[data-slot="account-popover"]').waitFor({ state: "detached" });
      }
      expect(seen["main"]).toEqual(seen["header"]);
      // Advice for the developer of the app is not for the user in front of it.
      expect(seen["main"]?.join()).toContain("has lost its connection.");
      expect(seen["main"]?.join()).not.toMatch(/ask the user/i);
      const views = new Set(seen["main"]?.map((moment) => /\w+/.exec(moment)?.[0]));
      expect(views).toEqual(
        new Set("picker handoff fallback qr expired pending error connected".split(" ")),
      );
    },
  );

  test("has the same panels as the kit, for the login and account pages of an app", async ({
    onTestFinished,
  }) => {
    const url = await serveStatic(join(await appIn("base-nova"), "dist"), onTestFinished);
    const seen: string[][] = [];
    for (const panels of ["kit", "block"]) {
      const { page, complaints } = await visit(browser, url, phone + RECORD_DIALOG, onTestFinished);
      await page.setViewportSize({ width: 320, height: 640 });
      page.setDefaultTimeout(12_000);
      await page.goto(`${url}?panels=${panels}`);
      seen.push(await walk(page));
      const slot = (name: string): Locator => page.locator(`[data-slot="${name}"]`);
      expect(await slot("account-panel").getAttribute("data-view"), panels).toBe("account");
      expect(await page.evaluate("document.documentElement.scrollWidth"), panels).toBe(320);
      await slot("receive").click();
      await slot("receive-qr").waitFor();
      await slot("back").click();
      await slot("network-button").click();
      await slot("network-switcher").waitFor();
      await slot("back").click();
      await slot("disconnect").click();
      await slot("account-panel").waitFor({ state: "detached" });
      await slot("connect-panel").and(page.locator('[data-view="picker"]')).waitFor();
      expect(complaints, panels).toEqual([]);
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0]?.length).toBeGreaterThan(8);
  });

  test.for(["base-nova", "radix-nova"])(
    "installs in a %s app, takes its theme and connects a wallet",
    async (style, { expect: check, onTestFinished }) => {
      const url = await serve(await appIn(style), ["vite", "preview"], onTestFinished);
      const { page, complaints } = await visit(browser, url, extension, onTestFinished);
      const slot = (name: string): Locator => page.locator(`[data-slot="${name}"]`);

      // The kit in the header and the block in the page, both in the app's own colors.
      for (const area of ["header", "main"]) {
        const button = page.locator(area).getByRole("button", { name: "Connect wallet" });
        await button.waitFor();
        // It fades in from the placeholder.
        await check
          .poll(() => styleOf(button, "background-color"), { message: area })
          .toBe("rgb(154, 52, 18)");
        expect(await styleOf(button, "border-top-left-radius"), area).toBe("3px");
        await button.click();
        await slot("connect-modal").waitFor();
        expect(await styleOf(slot("connect-modal"), "background-color")).toBe("rgb(255, 253, 250)");
        expect(await slot("connect-modal").getAttribute("data-view")).toBe("picker");
        await page.keyboard.press("Escape");
        await slot("connect-modal").waitFor({ state: "detached" });
        await check
          .poll(() => button.evaluate((node) => node === document.activeElement))
          .toBe(true);
      }

      const block = page.locator("main");
      await block.getByRole("button", { name: "Connect wallet" }).click();
      await slot("wallet-option").filter({ hasText: EXTENSION.name }).click();
      await slot("connect-modal").waitFor({ state: "detached" });
      const account = block.getByRole("button", { name: /0xf39F…2266/ });
      await block.getByText("You’re on Ethereum").waitFor();
      await block.getByText("This page needs Base.").waitFor();
      await block.getByRole("button", { name: "Switch to Base" }).click();
      await block.locator("[data-network-status=supported]").getByText("Base").waitFor();
      await block
        .locator(`[data-slot=connect-button][data-address="${EXTENSION.address}"]`)
        .and(page.locator("[data-state=connected]"))
        .waitFor();
      await slot("network-switcher").waitFor({ state: "detached" });

      await account.click();
      await slot("receive").click();
      await slot("receive-qr").waitFor();
      await slot("back").click();
      await slot("disconnect").click();
      await block.getByRole("button", { name: "Connect wallet" }).waitFor();
      // The scroll lock in the app's own Radix dialog adds this `<style>`. Any other one is ours.
      const scrollLock = "sha256-nzTgYzXYDNe6BAHiiI7NNlfK8n/auuOAhh2t92YvuXo=";
      const isScrollLock = (complaint: string): boolean =>
        style === "radix-nova" && complaint.includes(scrollLock);
      expect(complaints.filter((complaint) => !isScrollLock(complaint))).toEqual([]);
    },
  );

  test("shows a name only to whom it belongs, the balance, and a link that works", async ({
    onTestFinished,
  }) => {
    const url = await serveStatic(join(await appIn("base-nova"), "dist"), onTestFinished);
    for (const owner of [EXTENSION.address, OTHER]) {
      const { page } = await visit(browser, url, extension, onTestFinished);
      const chain = mockChain({
        balance: 1_500_000_000_000_000_000n,
        ens: [{ address: EXTENSION.address, name: "alice.eth", owner }],
      })({});
      await page.route("**/rpc", async (route) => {
        const { id, method, params } = route.request().postDataJSON();
        const answer = await chain.request({ method, params }).then(
          (result) => ({ result }),
          ({ code, message }) => ({ error: { code, message } }),
        );
        await route.fulfill({ json: { jsonrpc: "2.0", id, ...answer } });
      });
      await page.goto(`${url}?names`);
      const block = page.locator("main");
      const slot = (name: string): Locator => page.locator(`[data-slot="${name}"]`);
      await block.getByRole("button", { name: "Connect wallet" }).click();
      await slot("wallet-option").click();
      await slot("connect-modal").waitFor({ state: "detached" });
      const button = block.locator('[data-slot="connect-button"]');
      await button.click();
      await slot("balance").filter({ hasText: "1.5 ETH" }).waitFor();
      await button
        .locator('[data-slot="fingerprint"], [data-slot="ens"]')
        .filter({ hasText: owner === OTHER ? "0xf39F…2266" : "alice.eth" })
        .waitFor();
      const lefts = await page
        .locator('[data-slot="account-actions"] svg')
        .evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect().left));
      expect(lefts).toHaveLength(3);
      expect(new Set(lefts).size).toBe(1);
      const portrait = slot("portrait");
      // By the radius of the app, which is 3px, and the size of the portrait.
      expect(
        await styleOf(portrait.locator('[data-slot="avatar"]'), "border-top-left-radius"),
      ).toBe("5.4px");
      // As laid out, because the popover is still growing.
      const dock = await portrait
        .locator('[data-slot="network-button"]')
        .evaluate((node: HTMLElement) => Math.min(node.offsetWidth, node.offsetHeight));
      expect(dock).toBeGreaterThanOrEqual(44);
      expect(await slot("explorer").getAttribute("href")).toBe(
        `https://explorer.example/address/${EXTENSION.address}`,
      );
    }
  });

  test("forgets a declined switch once there is another account, or none", async ({
    onTestFinished,
  }) => {
    const url = await serveStatic(join(await appIn("base-nova"), "dist"), onTestFinished);
    const { page } = await visit(browser, url, stubborn, onTestFinished);
    const block = page.locator("main");
    const connect = async (): Promise<void> => {
      await block.getByRole("button", { name: "Connect wallet" }).click();
      await page.locator('[data-slot="wallet-option"]').click();
      await page.locator('[data-slot="connect-modal"]').waitFor({ state: "detached" });
    };
    const decline = async (): Promise<void> => {
      await block.getByRole("button", { name: "Switch to Base" }).click();
      await block.getByText("Switch declined").waitFor();
    };
    await connect();
    await decline();
    await page.evaluate(`pickAccount("${OTHER}")`);
    await block.getByText("0x7099…79C8").waitFor();
    await block.getByText("You’re on Ethereum").waitFor({ timeout: 5_000 });
    await decline();
    await page.evaluate("pickAccount()");
    await connect();
    await block.getByText("You’re on Ethereum").waitFor({ timeout: 5_000 });
    expect(await block.getByText("Switch declined").count()).toBe(0);
  });
});
