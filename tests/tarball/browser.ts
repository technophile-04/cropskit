import { type ChildProcess, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { type Browser, type Page } from "playwright";
import { rolldown } from "rolldown";

/** Runs something when the test ends. Tests here run side by side, so each has to pass its own. */
export type OnFinished = (cleanUp: () => void | Promise<void>) => void;

const repo = resolve(import.meta.dirname, "../..");
const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const EXTENSION = {
  name: "Example Wallet",
  rdns: "org.example.wallet",
  address: ADDRESS,
} as const;

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await new Promise((ready) => server.once("listening", ready));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a string only for UNIX sockets.
  const { port } = server.address() as AddressInfo;
  await new Promise((closed) => server.close(closed));
  return port;
}

async function stop(server: ChildProcess): Promise<void> {
  if (server.pid === undefined || server.exitCode !== null) return;
  const closed = new Promise((done) => server.once("close", done));
  // The whole group, because the framework runs its server in a child of its own.
  process.kill(-server.pid, "SIGTERM");
  await closed;
}

/** Starts an app's own production server until the test ends, and returns its URL. */
export async function serve(
  app: string,
  command: readonly string[],
  onFinished: OnFinished,
): Promise<string> {
  const port = await freePort();
  const [bin = "", ...args] = command;
  const server = spawn(join(app, "node_modules/.bin", bin), [...args, "--port", String(port)], {
    cwd: app,
    detached: true,
    env: { ...process.env, NODE_ENV: undefined, NEXT_TELEMETRY_DISABLED: "1" },
  });
  onFinished(() => stop(server));
  let output = "";
  for (const stream of [server.stdout, server.stderr])
    stream.on("data", (chunk: Buffer) => void (output += chunk.toString()));

  const url = `http://localhost:${port}/`;
  for (let tries = 0; tries < 150 && server.exitCode === null; tries += 1) {
    if (
      await fetch(url).then(
        ({ ok }) => ok,
        () => false,
      )
    )
      return url;
    await new Promise((next) => setTimeout(next, 100));
  }
  throw new Error(`${command.join(" ")} did not serve ${url}\n${output}`);
}

/** Serves files the way a static host or an IPFS gateway does. */
export async function serveStatic(dir: string, onFinished: OnFinished): Promise<string> {
  const types: Record<string, string> = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
  };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const file = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    readFile(join(dir, file)).then(
      (body) => {
        const type = types[file.split(".").at(-1) ?? ""] ?? "application/octet-stream";
        response.writeHead(200, { "content-type": type }).end(body);
      },
      () => response.writeHead(404).end(),
    );
  }).listen(0);
  onFinished(() => void server.close());
  await new Promise((ready) => server.once("listening", ready));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a string only for UNIX sockets.
  return `http://localhost:${(server.address() as AddressInfo).port}/`;
}

const ONE_WALLET = `import { mockWallet } from "@cropskit/testing";
mockWallet({ name: "${EXTENSION.name}", rdns: "${EXTENSION.rdns}", accounts: ["${ADDRESS}"], isAuthorized: true }).announce();`;

/**
 * A script that puts wallet extensions in the page before any of the page's own scripts run: the
 * one above, or those that `source` announces with `@cropskit/testing`.
 */
export async function bundleExtension(source = ONE_WALLET): Promise<string> {
  const entry = "virtual:extension";
  const bundle = await rolldown({
    input: entry,
    cwd: repo,
    logLevel: "silent",
    plugins: [
      {
        name: "extension",
        resolveId: (id) =>
          id === entry
            ? id
            : id === "@cropskit/testing"
              ? join(repo, "packages/testing/dist/index.js")
              : null,
        load: (id) => (id === entry ? source : null),
      },
    ],
  });
  const { output } = await bundle.generate({ format: "iife", minify: true });
  await bundle.close();
  return output[0].code;
}

/** Runs in the page: notes every Wallet State that reaches the DOM, from the server's HTML on. */
const RECORD_STATUSES = `
window.statuses = [];
new MutationObserver(() => {
  const status = document.querySelector("[data-status]")?.dataset.status;
  if (status && status !== window.statuses.at(-1)) window.statuses.push(status);
}).observe(document, { subtree: true, childList: true, attributes: true });`;

export type Visit = {
  page: Page;
  /**
   * Console errors and warnings, uncaught errors, and requests and sockets to anyone but the app.
   * None of those get out: a test that needs an answer routes them on `page`, which goes first.
   */
  complaints: string[];
  /** Every Wallet State shown since the page last loaded, in order. */
  statuses: () => Promise<string[]>;
};

/** Opens a fresh browser profile that has the extension installed. */
export async function visit(
  browser: Browser,
  url: string,
  extension: string,
  onFinished: OnFinished,
): Promise<Visit> {
  const context = await browser.newContext();
  onFinished(() => context.close());
  await context.addInitScript(RECORD_STATUSES);
  await context.addInitScript(extension);
  const complaints: string[] = [];
  // All before the page loads, because what it does first is what matters most.
  await context.route(
    ({ href }) => /^https?:/.test(href) && !href.startsWith(url),
    (route) => route.abort(),
  );
  await context.routeWebSocket(
    ({ host }) => host !== new URL(url).host,
    (socket) => void complaints.push(`socket to ${socket.url()}`),
  );
  const page = await context.newPage();
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) complaints.push(message.text());
  });
  page.on("pageerror", (error) => complaints.push(String(error)));
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(url))
      complaints.push(`request to ${request.url()}`);
  });
  // The strictest style policy there is: no `<style>` tags and no `style` attributes in HTML. What
  // breaks it ends up in the console.
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers(), "content-security-policy": "style-src 'self'" };
    await route.fulfill({ response, headers });
  });
  await page.goto(url);
  return { page, complaints, statuses: () => page.evaluate("window.statuses") };
}
