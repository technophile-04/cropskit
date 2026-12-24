/**
 * Takes a picture of every view in the playground: desktop and phone, light and dark, plus the page
 * around them. Fails when a page logs an error or asks another website for something.
 * Usage: node scripts/shoot-playground.ts [output directory]
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { createServer } from "vite-plus";

const output = resolve(process.argv[2] ?? ".artifacts/screenshots");
const ORIGIN = "http://127.0.0.1:5198";
/** What to look at: a scenario, then slots to click once it is there. */
const VIEWS: Record<string, readonly [scenario: string, ...clicks: string[]]> = {
  ...Object.fromEntries(
    "form connect pending declined qr account receive network unsupported empty three hung duplicate"
      .split(" ")
      .map((scenario) => [scenario, [scenario]] as const),
  ),
  "unsupported-account": ["unsupported", "connect-button"],
  "networks-list": ["account", "network-button"],
  "qr-skeleton": ["qr"],
  recipient: ["form"],
  "recipient-address": ["form"],
};
/** What to type as the recipient in some of them. */
const RECIPIENTS: Record<string, string> = {
  recipient: "atg.eth",
  "recipient-address": "0x34aA3F359A9D614239015126635CE7732c18fDF3",
};
/** In place of the relay inside the page: one that never picks up, so that no code arrives. */
const SILENT_RELAY = `globalThis.WebSocket = class extends EventTarget {
  readyState = 0;
  send() {}
  close() {}
};`;
const DEVICES = {
  desktop: { viewport: { width: 1024, height: 768 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)",
  },
  narrow: { viewport: { width: 320, height: 640 } },
};
const problems: string[] = [];

/** Opens a page of the playground, looks at it once it is still, and saves what it sees. */
async function shoot(
  browser: Browser,
  name: string,
  path: string,
  options: Parameters<Browser["newContext"]>[0],
  {
    prepare = async () => {},
    isSilent = false,
    fullPage = false,
  }: { prepare?: (page: Page) => Promise<void>; isSilent?: boolean; fullPage?: boolean } = {},
): Promise<void> {
  const context = await browser.newContext({ deviceScaleFactor: 2, ...options });
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  page.on("console", (message) => {
    // The simulation keeps the WalletConnect SDK from asking its server about this website.
    if (message.type() === "error" && !/frame-src|connect-src/.test(message.text()))
      problems.push(`${name}: ${message.text()}`);
  });
  await context.route(
    (url) => url.origin !== ORIGIN && url.protocol.startsWith("http"),
    async (route) => {
      problems.push(`${name}: request to ${route.request().url()}`);
      await route.abort();
    },
  );
  if (isSilent)
    await context.route(/walletconnect\/test\/relay\.ts/, (route) =>
      route.fulfill({ contentType: "text/javascript", body: SILENT_RELAY }),
    );
  await page.goto(`${ORIGIN}${path}`);
  await prepare(page);
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage });
  await context.close();
}

await mkdir(output, { recursive: true });
const server = await createServer({
  root: resolve(import.meta.dirname, "../apps/playground"),
  server: { host: "127.0.0.1", port: 5198, strictPort: true },
  // Of its own, so that it does not disturb a playground that is already running.
  cacheDir: "node_modules/.vite-screenshots",
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch();
try {
  const schemes = ["light", "dark"] as const;
  const shots = schemes.flatMap((colorScheme) => [
    ...Object.entries(DEVICES).flatMap(([device, options]) =>
      Object.entries(VIEWS).map(([view, [scenario, ...clicks]]) => async () => {
        await shoot(
          browser,
          `${view}-${device}-${colorScheme}`,
          `/preview.html?scenario=${scenario}`,
          { ...options, colorScheme },
          {
            isSilent: view === "qr-skeleton",
            prepare: async (page) => {
              // The page around it normally does this.
              await page.evaluate(`document.documentElement.className = "${colorScheme}"`);
              for (const slot of clicks) await page.click(`[data-slot="${slot}"]:enabled`);
              const recipient = RECIPIENTS[view];
              if (recipient !== undefined) await page.fill("[name=recipient]", recipient);
            },
          },
        );
      }),
    ),
    () =>
      shoot(browser, `pitch-fold-${colorScheme}`, `/?theme=${colorScheme}`, {
        viewport: { width: 1280, height: 900 },
      }),
    ...([1280, 390] as const).map(
      (width) => () =>
        shoot(
          browser,
          `pitch-${width}-${colorScheme}`,
          `/?scenario=qr&theme=${colorScheme}`,
          { viewport: { width, height: 900 } },
          { fullPage: true },
        ),
    ),
  ]);
  // A few at a time, or timers in the pages run late.
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let next = shots.shift(); next; next = shots.shift()) await next();
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
console.log(problems.length > 0 ? problems.join("\n") : `✓ screenshots in ${output}`);
if (problems.length > 0) process.exitCode = 1;
