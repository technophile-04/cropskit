import { execFile } from "node:child_process";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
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

const repo = resolve(import.meta.dirname, "../..");
const run = promisify(execFile);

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

/** The packages under test, packed the way they are published. */
const PACKAGES = ["core", "react"];

let workDir: string;
let version: string;
let browser: Browser;
let extension: string;

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "cropskit-tarball-"));
  await Promise.all(
    PACKAGES.map((name) =>
      run("pnpm", ["pack", "--out", join(workDir, `cropskit-${name}.tgz`)], {
        cwd: join(repo, "packages", name),
      }),
    ),
  );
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

/** Runs a command from the repo root, so every app uses the repo's pinned pnpm. */
async function exec(command: string, ...args: string[]): Promise<void> {
  try {
    await run(command, args, {
      cwd: repo,
      env: { ...process.env, CI: "1", NODE_ENV: undefined, NEXT_TELEMETRY_DISABLED: "1" },
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    const report = error instanceof Error && "stdout" in error ? String(error.stdout) : "";
    throw new Error(`${report}\n${String(error)}`, { cause: error });
  }
}

const pnpm = (app: string, ...args: string[]): Promise<void> => exec("pnpm", "--dir", app, ...args);

/** Copies an app out of the repo, installs the tarballs in it, builds it and typechecks it. */
async function build({ name, fixtures, source, build: command }: App): Promise<string> {
  const app = join(workDir, name.replaceAll(/\W+/g, "-"));
  const fixture = (path: string): string => join(repo, "tests/tarball/fixtures", path);
  for (const layer of fixtures) await cp(fixture(layer), app, { recursive: true });
  await cp(fixture("shared"), join(app, source), { recursive: true });
  for (const tarball of PACKAGES.map((packed) => `cropskit-${packed}.tgz`))
    await cp(join(workDir, tarball), join(app, tarball));

  await pnpm(app, "install", "--no-frozen-lockfile");
  const installed = await readdir(join(app, "node_modules/.pnpm"));
  expect(installed.filter((dependency) => VENDOR_SDKS.test(dependency))).toEqual([]);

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
    async (app, { onTestFinished }) => {
      const url = await app.serve(await build(app), onTestFinished);
      const { page, complaints, statuses } = await visit(browser, url, extension, onTestFinished);

      // The extension has approved this site before, but the user never connected it here.
      await page.getByRole("button", { name: EXTENSION.name }).waitFor();
      expect(await statuses()).toEqual(["loading", "disconnected"]);
      // `injected()` is configured too, and has nothing to offer.
      expect(await page.getByRole("button").count()).toBe(1);
      expect(await page.locator(`[data-client-version="${version}"]`).count()).toBe(1);

      // Our packages put nothing in the page: no wrapper around the app, and no styles.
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

      expect(complaints).toEqual([]);
    },
  );
});
