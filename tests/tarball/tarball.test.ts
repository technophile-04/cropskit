import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import {
  bundleExtension,
  EXTENSION,
  type OnFinished,
  serve,
  serveStatic,
  visit,
} from "./browser.ts";
import { exec, packAll, pnpm, repo, run, TARBALLS } from "./pack.ts";

/** SDKs an app must never receive unless it asks for them. */
const VENDOR_SDKS =
  /^(@walletconnect|@reown|@metamask|@coinbase|@base-org|@safe-global|@privy-io|@dynamic-labs|@getpara|thirdweb|porto|accounts)\b/;

type App = {
  name: string;
  /** Copied on top of each other, in order. */
  fixtures: readonly string[];
  /** Where the shared `wallet.tsx` goes. */
  source: string;
  build: readonly string[];
  serve: (app: string, onFinished: OnFinished) => Promise<string>;
  /** Whether the server renders each request from its cookies. */
  readsCookies: boolean;
  /** The scope of the one vendor whose SDK this app asks for. */
  vendor?: string;
};

const next = (name: string, bundler: string): App => ({
  name: `Next.js 16 (${name})`,
  fixtures: ["next"],
  source: "app",
  build: ["next", "build", bundler],
  serve: (app, onFinished) => serve(app, ["next", "start"], onFinished),
  readsCookies: true,
});

const apps: readonly App[] = [
  next("Turbopack", "--turbopack"),
  next("webpack", "--webpack"),
  {
    ...next("static export", "--turbopack"),
    fixtures: ["next", "next-export"],
    serve: (app, onFinished) => serveStatic(join(app, "out"), onFinished),
    readsCookies: false,
  },
  {
    name: "TanStack Start",
    fixtures: ["start"],
    source: "src",
    build: ["vite", "build"],
    serve: (app, onFinished) => serve(app, ["vite", "preview"], onFinished),
    readsCookies: true,
  },
  {
    name: "Vite 8",
    fixtures: ["vite"],
    source: "src",
    build: ["vite", "build"],
    serve: (app, onFinished) => serve(app, ["vite", "preview"], onFinished),
    readsCookies: false,
  },
];

const walletConnectApp: App = {
  ...next("WalletConnect", "--turbopack"),
  fixtures: ["next", "next-walletconnect"],
  vendor: "@walletconnect+",
};

let workDir: string;
let version: string;
let browser: Browser;
let extension: string;

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "cropskit-tarball-"));
  await packAll(workDir);
  const { stdout } = await run("tar", [
    "-xzOf",
    join(workDir, "cropskit-core.tgz"),
    "package/package.json",
  ]);
  ({ version } = JSON.parse(stdout));
  [browser, extension] = await Promise.all([chromium.launch(), bundleExtension()]);
});

afterAll(async () => {
  await browser.close();
  await rm(workDir, { recursive: true, force: true });
});

const fixture = (path: string): string => join(repo, "tests/tarball/fixtures", path);

/** Copies an app out of the repo, installs the tarballs in it, builds it and typechecks it. */
async function build({ name, fixtures, source, build: command, vendor }: App): Promise<string> {
  const app = join(workDir, name.replaceAll(/\W+/g, "-"));
  for (const layer of fixtures) await cp(fixture(layer), app, { recursive: true });
  await cp(fixture("shared"), join(app, source), { recursive: true });
  for (const tarball of TARBALLS) await cp(join(workDir, tarball), join(app, tarball));

  await pnpm(app, "install", "--no-frozen-lockfile");
  const installed = await readdir(join(app, "node_modules/.pnpm"));
  const vendorSdks = installed.filter((dependency) => VENDOR_SDKS.test(dependency));
  expect(vendorSdks.filter((sdk) => vendor === undefined || !sdk.startsWith(vendor))).toEqual([]);

  await pnpm(app, "exec", ...command);
  // After the build, because frameworks generate route types while they build.
  await exec(process.execPath, join(repo, "scripts/check-types.ts"), app);
  return app;
}

/** What the server sends to a visitor with these cookies, before any script runs. */
async function serverRender(
  url: string,
  cookie: string,
): Promise<{ status: string; chain: string }> {
  const html = await (await fetch(url, { headers: { cookie } })).text();
  const read = (attribute: string): string =>
    html.match(new RegExp(`data-${attribute}="([^"]*)"`))?.[1] ?? "missing";
  return { status: read("status"), chain: read("chain") };
}

describe.concurrent("the packed tarballs", () => {
  test.for(apps)(
    "install, build, typecheck and connect a wallet in $name",
    async (app, { expect: check, onTestFinished }) => {
      const url = await app.serve(await build(app), onTestFinished);
      const { page, complaints, statuses } = await visit(browser, url, extension, onTestFinished);

      // The extension has approved this site before, but the user never connected it here.
      await page.getByRole("button", { name: EXTENSION.name }).waitFor();
      expect(await statuses()).toEqual(["loading", "disconnected"]);
      // `injected()` is configured too, and has nothing to offer.
      const rows = page.locator("section > button:not([data-cropskit])");
      expect(await rows.count()).toBe(1);
      expect(await page.locator(`[data-client-version="${version}"]`).count()).toBe(1);

      // Our packages put no wrapper around the app, and no styles in the page but the stylesheet.
      expect(await page.locator("body > main > section, #root > main > section").count()).toBe(1);
      expect(await page.locator("style").count()).toBe(0);

      await page.getByRole("button", { name: EXTENSION.name }).click();
      await page.getByRole("button", { name: EXTENSION.address }).waitFor();

      await page.reload();
      await page.getByRole("button", { name: EXTENSION.address }).waitFor();
      expect(await statuses()).toEqual(["loading", "connected"]);

      if (app.readsCookies) {
        const cookies = await page.context().cookies();
        const alice = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
        const bob = alice.replaceAll('"chainId":1', '"chainId":11155111');
        expect(bob).not.toBe(alice);
        const pages = await Promise.all(
          Array.from({ length: 20 }, (_, index) => serverRender(url, index % 2 ? bob : alice)),
        );
        expect(pages).toEqual(
          pages.map((_, index) => ({ status: "loading", chain: index % 2 ? "11155111" : "1" })),
        );
      }

      await page.getByRole("button", { name: EXTENSION.address }).click();
      await page.getByRole("button", { name: EXTENSION.name }).waitFor();
      await page.reload();
      await page.getByRole("button", { name: EXTENSION.name }).waitFor();
      expect(await statuses()).toEqual(["loading", "disconnected"]);

      // The kit, with its stylesheet from the tarball.
      const kit = page.locator("[data-slot=connect-button]");
      await check
        .poll(() => kit.evaluate((node) => getComputedStyle(node).backgroundColor))
        .toBe("rgb(80, 68, 200)");
      await kit.click();
      await page.getByRole("dialog").getByRole("button", { name: EXTENSION.name }).click();
      await page.getByRole("button", { name: "0xf39F…2266 Ethereum" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
      await page.getByRole("button", { name: "Connect wallet" }).waitFor();

      expect(complaints).toEqual([]);
    },
  );

  test(`load the WalletConnect SDK only when the user asks, in ${walletConnectApp.name}`, async ({
    onTestFinished,
  }) => {
    const app = await build(walletConnectApp);
    const url = await walletConnectApp.serve(app, onTestFinished);
    const { page, complaints, statuses } = await visit(browser, url, extension, onTestFinished);
    // What the relay does to a domain that is not on the project's list: it lets the socket open,
    // and closes it once the app says who it is.
    const sockets: string[] = [];
    await page.routeWebSocket(/^wss:/, (socket) => {
      sockets.push(new URL(socket.url()).host);
      socket.onMessage(
        () => void socket.close({ code: 3000, reason: "Unauthorized: origin not allowed" }),
      );
    });
    // The page that lets a wallet check which website is asking.
    const verify = "https://verify.walletconnect.org/";
    await page.route(`${verify}**`, (route) => route.fulfill({ body: "" }));
    const scripts = (): Promise<number> =>
      page.evaluate(
        "performance.getEntriesByType('resource').filter((r) => /\\.js/.test(r.name)).length",
      );
    const button = page.getByRole("button", { name: "WalletConnect" });

    // Once without a session, and once more with what a failed attempt leaves behind.
    for (const visitNumber of [1, 2]) {
      await page.reload({ waitUntil: "networkidle" });
      await button.waitFor();
      expect(await statuses()).toEqual(["loading", "disconnected"]);
      expect(complaints, `visit ${visitNumber}`).toEqual([]);
      expect(sockets).toEqual([]);
      if (visitNumber === 1) expect(await page.evaluate("indexedDB.databases()")).toEqual([]);

      const scriptsBefore = await scripts();
      await button.click();
      await page
        .getByRole("alert")
        .filter({ hasText: "The pairing relay refused this website's address." })
        .waitFor();
      expect(await scripts()).toBeGreaterThan(scriptsBefore);
      expect(new Set(sockets)).toEqual(new Set(["relay.walletconnect.org"]));
      // The SDK logs the refusal itself. What matters is that it told nobody else.
      const requests = complaints.filter((complaint) => complaint.startsWith("request to"));
      expect(requests.filter((request) => !request.includes(verify))).toEqual([]);
      complaints.length = 0;
      sockets.length = 0;
    }
  });
});
