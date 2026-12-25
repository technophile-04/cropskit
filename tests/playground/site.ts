import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, inject } from "vite-plus/test";
import { installExtension } from "./extension.ts";

const url = inject("site");
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

export type Extension = Parameters<typeof installExtension>[0];
type Visit = {
  onFinished: (cleanUp: () => Promise<void>) => void;
  extensions?: readonly Extension[];
  options?: Parameters<Browser["newContext"]>[0];
};

/** A page of the site for a new visitor. An error, or a request to anywhere else, fails the test. */
export async function visit(
  path: string,
  { onFinished, extensions = [], options }: Visit,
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
  const page = await context.newPage();
  page.on("pageerror", (error) => complaints.push(error.message));
  await page.goto(url + path);
  // The markup is there before React is, which only then hears of clicks.
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("main button, main input") ?? {}).some((key) =>
      key.startsWith("__react"),
    ),
  );
  return { page, context, asked };
}
