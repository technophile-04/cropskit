import { createRequire } from "node:module";
import type Axe from "axe-core";
import type { RunOptions } from "axe-core";
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  chromium,
  type Page,
} from "playwright";
import { afterAll, beforeAll, expect, inject } from "vite-plus/test";
import { installExtension } from "./extension.ts";

const url = inject("site");
/** Scrollbars that take room, as on Linux and Windows. Playwright hides them, and macOS floats them. */
const LINUX_SCROLLBARS = {
  ignoreDefaultArgs: ["--hide-scrollbars"],
  args: ["--disable-features=OverlayScrollbar,FluentOverlayScrollbar"],
};
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch(LINUX_SCROLLBARS);
});
afterAll(() => browser.close());

/** A page in the browser that the tests of a file share. */
export const newPage = (options: BrowserContextOptions): Promise<Page> => browser.newPage(options);

export type Extension = Parameters<typeof installExtension>[0];
type Visit = {
  onFinished: (cleanUp: () => Promise<void>) => void;
  extensions?: readonly Extension[];
  /** What to set up before the page loads. */
  prepare?: (context: BrowserContext) => Promise<void>;
  options?: Parameters<Browser["newContext"]>[0];
};

/** A page of the site for a new visitor. An error, or a request to anywhere else, fails the test. */
export async function visit(
  path: string,
  { onFinished, extensions = [], prepare, options }: Visit,
): Promise<{ page: Page; context: BrowserContext; asked: string[] }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  context.setDefaultTimeout(10_000);
  const complaints: string[] = [];
  /** What the page wanted from other websites. */
  const asked: string[] = [];
  onFinished(async () => {
    await context.close();
    expect(complaints).toEqual([]);
  });
  const { origin } = new URL(url);
  await context.route(
    (to) => to.protocol.startsWith("http") && to.origin !== origin,
    async (route) => {
      asked.push(route.request().url());
      await route.abort();
    },
  );
  for (const extension of extensions) await context.addInitScript(installExtension, extension);
  await prepare?.(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => complaints.push(error.message));
  await page.goto(url + path);
  // The markup is there before React is, which only then hears of clicks. That takes a busy runner a
  // while, and says nothing about what is under test.
  await page.waitForFunction(
    () =>
      Object.keys(document.querySelector("main button, main input") ?? {}).some((key) =>
        key.startsWith("__react"),
      ),
    undefined,
    { timeout: 30_000 },
  );
  return { page, context, asked };
}

const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

/** What axe has to say about a part of the page, by all rules or only some, once it stopped moving. */
export async function auditOf(
  page: Page,
  selector: string,
  options: RunOptions = {},
): Promise<string[]> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        // One that is called off has stopped too.
        .map(({ finished }) => finished.catch(() => undefined)),
    ),
  );
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axe });
  return page.evaluate(
    async ([root, rules]) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the script above puts it there.
      const { run } = (window as unknown as { axe: typeof Axe }).axe;
      const { violations } = await run(root, rules);
      return violations.flatMap(({ id, nodes }) =>
        nodes.map(({ target, failureSummary }) => `${id}: ${target.join()} ${failureSummary}`),
      );
    },
    [selector, options] as const,
  );
}
