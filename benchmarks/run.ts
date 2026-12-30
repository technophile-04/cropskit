/**
 * Compares cropskit, as packed for npm, with other wallet kits, and writes `results.json`.
 * Usage: pnpm bench   (builds first; needs a network; takes about a minute)
 *
 * Every kit gets the same page: its connect button in a Vite production build, set up the way its
 * own documentation says. The kits need different versions of `wagmi` and React, so each is also
 * compared with a page that has those and no kit. Direct dependencies are pinned. What those pull in
 * is not, so later runs can differ a little.
 */
import { spawnSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { type Browser, chromium } from "playwright";
import { serveRegistry } from "../tests/tarball/npm-registry.ts";
import { workDir } from "../scripts/work-dir.ts";
import { serveStatic } from "../tests/tarball/browser.ts";
import { packAll, pnpm, repo } from "../tests/tarball/pack.ts";

const WAGMI_3 = { wagmi: "3.7.12", viem: "2.58.15", "@tanstack/react-query": "5.108.9" };
const WAGMI_2 = { ...WAGMI_3, wagmi: "2.19.5" };
const REACT_19 = { react: "19.3.1", "react-dom": "19.3.1" };
const REACT_18 = { react: "18.3.1", "react-dom": "18.3.1" };
const HEADLESS = { "@cropskit/core": "latest", "@cropskit/react": "latest" };
const CROPSKIT = { ...HEADLESS, "@cropskit/ui": "latest" };
const WALLETCONNECT = {
  "@cropskit/walletconnect": "latest",
  "@walletconnect/universal-provider": "2.26.2",
};

type Setup = { app: string; dependencies: Record<string, string>; baseline?: string };
const SETUPS: Record<string, Setup> = {
  "wagmi 3, React 19": { app: "wagmi", dependencies: { ...WAGMI_3, ...REACT_19 } },
  "wagmi 2, React 19": { app: "wagmi", dependencies: { ...WAGMI_2, ...REACT_19 } },
  "wagmi 2, React 18": { app: "wagmi", dependencies: { ...WAGMI_2, ...REACT_18 } },
  cropskit: {
    app: "cropskit",
    dependencies: { ...CROPSKIT, ...WAGMI_3, ...REACT_19 },
    baseline: "wagmi 3, React 19",
  },
  // The others all come with WalletConnect, so this is the fair one to hold against them.
  "cropskit with WalletConnect": {
    app: "cropskit-walletconnect",
    dependencies: { ...CROPSKIT, ...WALLETCONNECT, ...WAGMI_3, ...REACT_19 },
    baseline: "wagmi 3, React 19",
  },
  // The hooks with a native `<dialog>` that draws every view, for apps that bring their own design.
  "cropskit headless": {
    app: "cropskit-headless",
    dependencies: { ...HEADLESS, ...WAGMI_3, ...REACT_19 },
    baseline: "wagmi 3, React 19",
  },
  "cropskit headless with WalletConnect": {
    app: "cropskit-headless-walletconnect",
    dependencies: { ...HEADLESS, ...WALLETCONNECT, ...WAGMI_3, ...REACT_19 },
    baseline: "wagmi 3, React 19",
  },
  "@rainbow-me/rainbowkit@2.2.11": {
    app: "rainbowkit",
    dependencies: { "@rainbow-me/rainbowkit": "2.2.11", ...WAGMI_2, ...REACT_19 },
    baseline: "wagmi 2, React 19",
  },
  "@reown/appkit@2.0.0": {
    app: "appkit",
    dependencies: {
      "@reown/appkit": "2.0.0",
      "@reown/appkit-adapter-wagmi": "2.0.0",
      ...WAGMI_3,
      ...REACT_19,
    },
    baseline: "wagmi 3, React 19",
  },
  "connectkit@1.9.2": {
    app: "connectkit",
    dependencies: { connectkit: "1.9.2", ...WAGMI_2, ...REACT_18 },
    baseline: "wagmi 2, React 18",
  },
};

const IDLE_MS = 10_000;
const CHECK_RUNS = 5;

/** Sizes in bytes, after minifying and gzip. */
type Code = {
  /** What the browser fetched by itself while the page loaded and sat idle. */
  loaded: number;
  /** Everything in the build, with what loads only after a click. */
  total: number;
};
type Measured = {
  js: Code;
  css: Code;
  nodeModules: { bytes: number; packages: number };
  /** What went to anyone but the page's own server, also from frames that a kit embeds. */
  idle: { requests: number; webSockets: number; hosts: Record<string, number> };
};

/** Every file below a directory, without following links. */
async function filesIn(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

/** What an install put on disk. A package that pnpm lists once for each set of peers counts once. */
async function weigh(app: string): Promise<Measured["nodeModules"]> {
  const store = join(app, "node_modules/.pnpm");
  const found = new Map<string, string>();
  for (const entry of await readdir(store, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "node_modules") continue;
    const modules = join(store, entry.name, "node_modules");
    for (const top of await readdir(modules, { withFileTypes: true })) {
      const names = top.name.startsWith("@")
        ? (await readdir(join(modules, top.name), { withFileTypes: true })).map((scoped) => ({
            path: join(modules, top.name, scoped.name),
            isReal: scoped.isDirectory(),
          }))
        : [{ path: join(modules, top.name), isReal: top.isDirectory() && top.name !== ".bin" }];
      for (const { path, isReal } of names) {
        if (!isReal) continue;
        const { name, version }: { name: string; version: string } = JSON.parse(
          await readFile(join(path, "package.json"), "utf8"),
        );
        found.set(`${name}@${version}`, path);
      }
    }
  }
  const files = (await Promise.all([...found.values()].map(filesIn))).flat();
  const sizes = await Promise.all(files.map(async (file) => (await stat(file)).size));
  return { bytes: sizes.reduce((sum, size) => sum + size, 0), packages: found.size };
}

async function measureCode(
  dist: string,
  loaded: ReadonlySet<string>,
  extension: string,
): Promise<Code> {
  const files = (await filesIn(dist)).filter((file) => file.endsWith(extension));
  const sizes = await Promise.all(
    files.map(async (file) => ({
      isLoaded: loaded.has(file.slice(dist.length)),
      bytes: gzipSync(await readFile(file), { level: 9 }).length,
    })),
  );
  const sum = (some: typeof sizes): number => some.reduce((total, { bytes }) => total + bytes, 0);
  return { loaded: sum(sizes.filter(({ isLoaded }) => isLoaded)), total: sum(sizes) };
}

/** Opens a page in a new browser profile without any wallet, and leaves it alone for a while. */
async function sitIdle(browser: Browser, name: string, dist: string) {
  const cleanUps: (() => void | Promise<void>)[] = [];
  try {
    const url = await serveStatic(dist, (cleanUp) => void cleanUps.push(cleanUp));
    const context = await browser.newContext();
    cleanUps.push(() => context.close());
    const page = await context.newPage();
    const own = new Set<string>();
    const others: string[] = [];
    let webSockets = 0;
    // The context also sees what workers and frames ask for.
    context.on("request", (request) => {
      const { protocol, pathname, host } = new URL(request.url());
      if (request.url().startsWith(url)) own.add(pathname);
      else if (/^https?:$/.test(protocol)) others.push(host);
    });
    page.on("websocket", (socket) => {
      webSockets += 1;
      others.push(new URL(socket.url()).host);
    });
    await page.goto(url);
    // A page that failed to start would look very light.
    await page
      .getByText(/connect/i)
      .first()
      .waitFor({ timeout: 20_000 });
    await page.waitForTimeout(IDLE_MS);
    return {
      own,
      idle: {
        requests: others.length - webSockets,
        webSockets,
        hosts: Object.fromEntries(
          [...new Set(others)]
            .toSorted()
            .map((host) => [host, others.filter((other) => other === host).length]),
        ),
      },
    };
  } catch (error) {
    throw new Error(`The page with ${name} did not start.`, { cause: error });
  } finally {
    await Promise.allSettled(cleanUps.map(async (cleanUp) => cleanUp()));
  }
}

async function install(work: string, registry: string, { app, dependencies }: Setup, id: number) {
  const dir = join(work, `app-${id}`);
  await mkdir(dir);
  await cp(join(repo, "benchmarks/apps/shared"), dir, { recursive: true });
  await cp(join(repo, "benchmarks/apps", app), join(dir, "src"), { recursive: true });
  const manifest = { name: "app", private: true, type: "module", dependencies };
  const save = (extra: object) =>
    writeFile(join(dir, "package.json"), JSON.stringify({ ...manifest, ...extra }, null, 2));
  await writeFile(join(dir, ".npmrc"), `@cropskit:registry=${registry}\n`);
  await writeFile(join(dir, "pnpm-workspace.yaml"), "strictDepBuilds: false\n");
  await save({});
  await pnpm(dir, "install", "--no-frozen-lockfile");
  const nodeModules = await weigh(dir);
  // Only now, because the build tool is the same for all and no part of a kit.
  await save({ devDependencies: { vite: "8.4.5" } });
  await pnpm(dir, "install", "--no-frozen-lockfile");
  await pnpm(dir, "exec", "vite", "build");
  return { dist: join(dir, "dist"), nodeModules };
}

function timeOneCheck(): number {
  const start = performance.now();
  const { status } = spawnSync(join(repo, "node_modules/.bin/vp"), ["check"], { cwd: repo });
  if (status !== 0) throw new Error("`vp check` fails, so its time says nothing.");
  return Math.round(performance.now() - start);
}

/** How long our own check takes when nothing changed, in milliseconds. */
function timeCheck(): { command: string; medianMs: number; runsMs: number[] } {
  timeOneCheck();
  const runsMs = Array.from({ length: CHECK_RUNS }, timeOneCheck);
  const medianMs = runsMs.toSorted((a, b) => a - b)[Math.floor(CHECK_RUNS / 2)] ?? 0;
  return { command: "vp check", medianMs, runsMs };
}

const work = await workDir("bench");
/** Undoes each step, as soon as there is something to undo. */
const cleanUps = [() => rm(work, { recursive: true, force: true })];
try {
  // First and alone, so that nothing else competes for the processor.
  const innerLoop = timeCheck();
  await packAll(work, ["core", "react", "ui", "walletconnect"]);
  const registry = await serveRegistry(work);
  cleanUps.push(async () => registry.close());
  const browser = await chromium.launch();
  cleanUps.push(() => browser.close());
  const measured = await Promise.all(
    Object.entries(SETUPS).map(async ([name, setup], id): Promise<[string, Measured]> => {
      const { dist, nodeModules } = await install(work, registry.url, setup, id);
      const { own, idle } = await sitIdle(browser, name, dist);
      const [js, css] = await Promise.all([
        measureCode(dist, own, ".js"),
        measureCode(dist, own, ".css"),
      ]);
      return [name, { js, css, nodeModules, idle }];
    }),
  );
  const byName = new Map(measured);
  const results = {
    date: new Date().toISOString().slice(0, 10),
    environment: {
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      processor: cpus()[0]?.model,
      chromium: browser.version(),
    },
    units: "bytes; js and css are minified and gzipped",
    idleSeconds: IDLE_MS / 1000,
    notes: [
      "kitOnly is the difference to the same page without a kit.",
      "The WalletConnect project id is a placeholder, so its services refuse some requests.",
      "Transitive dependencies are not pinned, and idle requests vary by one or two between runs.",
    ],
    innerLoop,
    apps: Object.fromEntries(
      measured.map(([name, result]) => {
        const { dependencies, baseline = "" } = SETUPS[name] ?? {};
        const base = byName.get(baseline);
        const kitOnly = base && {
          baseline,
          jsLoaded: result.js.loaded - base.js.loaded,
          jsTotal: result.js.total - base.js.total,
          cssLoaded: result.css.loaded - base.css.loaded,
          nodeModulesBytes: result.nodeModules.bytes - base.nodeModules.bytes,
          packages: result.nodeModules.packages - base.nodeModules.packages,
        };
        return [name, { dependencies, ...result, ...(kitOnly && { kitOnly }) }];
      }),
    ),
  };
  await writeFile(join(repo, "benchmarks/results.json"), `${JSON.stringify(results, null, 2)}\n`);
  console.table(
    Object.fromEntries(
      measured.map(([name, { js, css, nodeModules, idle }]) => [
        name,
        {
          "JS loaded (kB)": (js.loaded / 1000).toFixed(1),
          "JS total (kB)": (js.total / 1000).toFixed(1),
          "CSS (kB)": (css.loaded / 1000).toFixed(1),
          "node_modules (MB)": (nodeModules.bytes / 1e6).toFixed(1),
          packages: nodeModules.packages,
          "idle requests": idle.requests,
          sockets: idle.webSockets,
        },
      ]),
    ),
  );
  console.log(`vp check, warm: ${innerLoop.medianMs} ms`);
} finally {
  // One that fails must not keep the others from running, nor hide what went wrong above.
  for (const cleanUp of cleanUps.toReversed()) await cleanUp().catch(console.error);
}
