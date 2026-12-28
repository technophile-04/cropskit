import { resolve } from "node:path";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vite-plus/test";
import { serve } from "../tarball/browser.ts";

const cleanUps: (() => void | Promise<void>)[] = [];
let browser: Browser;
let url: string;

beforeAll(async () => {
  url = await serve(
    resolve(import.meta.dirname, "../../apps/web"),
    ["vite", "dev", "--strictPort", "--bypass-lock"],
    (cleanUp) => cleanUps.push(cleanUp),
  );
  browser = await chromium.launch();
  cleanUps.push(() => browser.close());
}, 60_000);
afterAll(async () => {
  await Promise.all(cleanUps.map(async (cleanUp) => cleanUp()));
});

test("the homepage does not rely on a term that only the glossary explains", async ({
  onTestFinished,
}) => {
  const page = await browser.newPage();
  onTestFinished(() => page.close());
  await page.goto(url);
  expect(await page.locator("body").innerText()).not.toMatch(/(mock|hostile) wallet/i);
});

test("the homepage previews each feature, remembers the picker style and respects motion preferences", async ({
  onTestFinished,
}) => {
  const page = await browser.newPage();
  onTestFinished(() => page.close());
  page.setDefaultTimeout(10_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  const hero = page.locator(".ck-crop");
  const button = (name: string) => hero.getByRole("button", { name, exact: true });
  // The server renders the default preview before the browser applies its motion preference.
  await hero.getByText("PAUSED", { exact: true }).waitFor();
  expect(await hero.getAttribute("data-frame")).toBe("ui-sharp");
  await page.evaluate(() => {
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = "img-src 'self' data:";
    document.head.append(policy);
  });
  expect(await hero.getAttribute("data-paused")).toBe("true");
  await button("Source").click();
  expect(await hero.getAttribute("data-frame")).toBe("source");
  expect(await button("Resume").count()).toBe(0);
  await page.mouse.move(0, 0);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await button("Source").blur();
  await hero.getByText("LIVE", { exact: true }).waitFor();

  await button("UI").click();
  await button("Win95").click();
  const icons = hero.locator('image[href^="data:image/svg+xml,"]');
  expect(await icons.count()).toBe(2);
  await icons.evaluateAll((items) =>
    Promise.all(
      items.map((item) => {
        const image = new Image();
        image.src = item.getAttribute("href") ?? "";
        return image.decode();
      }),
    ),
  );
  await button("UI").click();
  expect(await button("Win95").getAttribute("aria-pressed")).toBe("true");
  await button("Source").click();
  expect(await hero.getAttribute("data-frame")).toBe("source");
  await button("Dev").click();
  expect(await hero.getAttribute("data-frame")).toBe("dev");
  expect(await hero.textContent()).toContain("cropskit dev fund --address 0x34aA…fDF3 --json");
  await page.clock.fastForward(1600);
  expect(await hero.textContent()).toContain('"blockNumber": 1482');
  await button("Resume").click();
  await page.clock.fastForward(1600);
  await hero.getByText("1483", { exact: true }).waitFor();
  await button("EIP-6963").click();
  expect(await hero.getByRole("link", { name: "EIP-6963" }).getAttribute("href")).toBe(
    "https://eips.ethereum.org/EIPS/eip-6963",
  );

  const motion = () =>
    hero
      .locator(".ck-crop-dot, .ck-crop-flow, .ck-crop-packet")
      .evaluateAll((items) => [
        ...new Set(items.map((item) => getComputedStyle(item).animationPlayState)),
      ]);
  expect(await hero.getAttribute("data-paused")).toBe("true");
  expect(await motion()).toEqual(["paused"]);
  await button("Resume").click();
  expect(await hero.getAttribute("data-paused")).toBeNull();
  expect(await motion()).toEqual(["running"]);
  expect(await button("EIP-6963").evaluate((el) => el === document.activeElement)).toBe(true);

  // The preference can hide Resume while a keyboard user is on it.
  await button("Dev").click();
  await button("Resume").focus();
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Resume").waitFor({ state: "detached" });
  expect(await button("Dev").evaluate((el) => el === document.activeElement)).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await button("Dev").blur();
  await hero.getByText("LIVE", { exact: true }).waitFor();
});
