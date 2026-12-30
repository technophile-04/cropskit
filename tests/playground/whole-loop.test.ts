import type { BrowserContext, Locator, Page } from "playwright";
import { describe, test } from "vite-plus/test";
import { auditOf, visit } from "./site.ts";

declare global {
  interface Window {
    /** What the policy of the page refused, and in which section. */
    refused?: string[];
  }
}

const STILL = { reducedMotion: "reduce" } as const;
const SCHEMES = ["light", "dark"] as const;

const loopOf = (page: Page): Locator => page.getByRole("region", { name: "Test the whole app" });
const stepOf = (page: Page, name: string): Locator =>
  page.getByRole("list", { name: "Loop steps" }).getByRole("button", { name });
const appOf = (page: Page, step: string): Locator =>
  loopOf(page).getByRole("group", { name: `Example app, ${step} step` });

describe.concurrent("the whole loop on the homepage", () => {
  test("shows what each step does to the app", async ({ expect, onTestFinished }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished, options: STILL });

    await stepOf(page, "Impersonate").click();
    expect(await appOf(page, "Impersonate").innerText()).toMatch(
      /0xd8dA…6045[^]*10\.00 ETH[^]*0\.00 ETH[^]*Ready · no key needed/,
    );
    await stepOf(page, "Send").click();
    expect(await appOf(page, "Transact").innerText()).toMatch(
      /10\.00 ETH[^]*0\.00 ETH[^]*Sent · 0 popups/,
    );
    await stepOf(page, "Verify").click();
    expect(await appOf(page, "Verify").innerText()).toMatch(
      /10\.00 → 8\.50 ETH[^]*0\.00 → 1\.50 ETH[^]*Confirmed · 0 popups/,
    );
    expect(asked).toEqual([]);
  });

  test("plays once when it comes into view, and stops when told to", async ({ onTestFinished }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    await appOf(page, "Verify").waitFor();
    await page.clock.install();
    const stage = loopOf(page).locator(".loop-stage");
    // A glimpse of it is not enough.
    await stage.evaluate((node) =>
      window.scrollBy(0, node.getBoundingClientRect().top - window.innerHeight + 60),
    );
    await page.clock.runFor(1000);
    await appOf(page, "Verify").waitFor();

    await stage.scrollIntoViewIfNeeded();
    const pause = loopOf(page).getByRole("button", { name: "Pause the loop" });
    await pause.waitFor();
    // Someone who only watches has to be able to follow, so the clock stands still between them.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
    for (const step of ["Impersonate", "Transact"]) {
      await appOf(page, step).waitFor();
      await page.clock.runFor(3200);
    }
    // The outcome stays, and nothing moves until someone asks for it again.
    const play = loopOf(page).getByRole("button", { name: "Play the loop" });
    await play.waitFor();
    await page.clock.runFor(20_000);
    await appOf(page, "Verify").waitFor();

    await play.click();
    await appOf(page, "Impersonate").waitFor();
    await page.clock.runFor(3200);
    await appOf(page, "Transact").waitFor();

    await pause.click();
    await page.clock.runFor(20_000);
    await appOf(page, "Transact").waitFor();

    // A step that someone picks stays, also when the loop was playing.
    await play.click();
    await stepOf(page, "Impersonate").click();
    await page.clock.runFor(20_000);
    await appOf(page, "Impersonate").waitFor();
  });

  test("stands still at the outcome for who prefers reduced motion, until they play it", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, options: STILL });
    await page.clock.install();
    await loopOf(page).locator(".loop-stage").scrollIntoViewIfNeeded();
    await page.clock.runFor(20_000);
    await appOf(page, "Verify").waitFor();
    const play = loopOf(page).getByRole("button", { name: "Play the loop" });
    await play.click();
    await appOf(page, "Impersonate").waitFor();
    expect(await loopOf(page).evaluate((node) => node.getAnimations({ subtree: true }))).toEqual(
      [],
    );

    // The preference can also change while it plays.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await play.waitFor();
  });
});

/** What is new below the playground, by a selector for each section. */
const SECTIONS = [".loop", ".pillars"];

describe.concurrent("the homepage below the playground", () => {
  test("loads under a strict policy for styles and images, and uses no retired name", async ({
    expect,
    onTestFinished,
  }) => {
    const errors: string[] = [];
    const prepare = async (context: BrowserContext): Promise<void> => {
      context.on("console", (message) => {
        // The browser logs these for the whole page. The listener below knows which part each is from.
        if (message.type() === "error" && !/Content Security Policy/.test(message.text()))
          errors.push(message.text());
      });
      await context.addInitScript(() => {
        window.refused = [];
        document.addEventListener("securitypolicyviolation", ({ target, violatedDirective }) => {
          const section = target instanceof Element ? target.closest("section") : null;
          window.refused?.push(`${violatedDirective} in ${section?.className}`);
        });
      });
      await context.route("**/", async (route) => {
        const response = await route.fetch();
        const policy = "style-src 'self'; img-src 'self' data:";
        await route.fulfill({
          response,
          headers: { ...response.headers(), "content-security-policy": policy },
        });
      });
    };
    const { page, asked } = await visit("/", { onFinished: onTestFinished, prepare });
    for (const section of SECTIONS) {
      await page.locator(section).scrollIntoViewIfNeeded();
      expect(await page.locator(section).innerText()).not.toMatch(/hostile wallet|—/i);
      expect(await page.locator(section).locator("[style]").count(), section).toBe(0);
    }
    const refused = await page.evaluate(() => window.refused ?? []);
    // The playground above has styles of its own, which shows that the policy is in force.
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.filter((where) => /loop|pillars/.test(where))).toEqual([]);
    expect(errors).toEqual([]);
    expect(asked).toEqual([]);
  });

  test("draws each preview of the button in the theme that is written beside it", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    const looks = await page.locator(".pillar-themes > li").evaluateAll((items) =>
      items.map((item) => {
        const button = getComputedStyle(item.querySelector(".pillar-themes-button") ?? item);
        const [, primary = "", radius = ""] =
          /--primary: (\S+);--radius: (\S+);/.exec(item.textContent) ?? [];
        const sample = document.createElement("i");
        sample.style.cssText = `background: ${primary}; border-radius: ${radius}`;
        item.append(sample);
        const written = getComputedStyle(sample);
        return {
          written: [written.backgroundColor, written.borderRadius],
          drawn: [button.backgroundColor, button.borderRadius],
          isCut: button.clipPath !== "none",
        };
      }),
    );
    expect(looks.map(({ drawn }) => drawn)).toEqual(looks.map(({ written }) => written));
    // As in the ui package, only a radius of 0 leaves room for the cut.
    expect(looks.map(({ isCut }) => isCut)).toEqual([false, false, true]);
  });

  test.for(SCHEMES.flatMap((colorScheme) => [320, 1280].map((width) => ({ colorScheme, width }))))(
    "is accessible and fits at $width px, $colorScheme",
    async ({ colorScheme, width }, { expect, onTestFinished }) => {
      const { page } = await visit("/", {
        onFinished: onTestFinished,
        options: { ...STILL, colorScheme, viewport: { width, height: 900 } },
      });
      const heightOf = () => loopOf(page).evaluate((node) => node.clientHeight);
      const height = await heightOf();
      const found: string[] = [];
      for (const name of ["Impersonate", "Send", "Verify"]) {
        await stepOf(page, name).click();
        found.push(...(await auditOf(page, ".loop")));
        if ((await heightOf()) !== height) found.push(`${name} moves the page below it.`);
      }
      for (const section of SECTIONS.slice(1)) found.push(...(await auditOf(page, section)));
      expect(found).toEqual([]);
      const beyond = await page.locator(SECTIONS.join()).evaluateAll((sections) =>
        sections
          .flatMap((section) => [...section.querySelectorAll("*")])
          .filter((node) => node.getBoundingClientRect().right > document.body.clientWidth)
          .map((node) => node.outerHTML.slice(0, 80)),
      );
      expect(beyond).toEqual([]);
    },
  );
});
