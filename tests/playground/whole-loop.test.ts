import type { BrowserContext, Locator, Page } from "playwright";
import { describe, test } from "vite-plus/test";
import { auditOf, visit } from "./site.ts";

const STILL = { reducedMotion: "reduce" } as const;
const SCHEMES = ["light", "dark"] as const;

const loopOf = (page: Page): Locator => page.getByRole("region", { name: "Test the whole app" });
const stepOf = (page: Page, name: string): Locator =>
  page.getByRole("list", { name: "Steps of the loop" }).getByRole("button", { name });
const currentStep = (page: Page): Promise<string | null> =>
  loopOf(page).locator('[aria-current="step"]').textContent();
/** What the app under test shows, a line for each part. */
const appOf = (page: Page): Promise<string> => loopOf(page).locator(".vault").innerText();

describe.concurrent("the whole loop on the homepage", () => {
  test("moves the agent and the app together, one step at a time", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished, options: STILL });
    const trace = loopOf(page).locator(".loop-trace");

    await stepOf(page, "Impersonate").click();
    await trace.getByText("cropskit dev impersonate --address 0xd8dA…6045").waitFor();
    await trace.getByText("page.click").first().waitFor({ state: "hidden" });
    expect(await appOf(page)).toContain("Connect wallet");
    expect(await appOf(page)).toContain("Not connected");

    await stepOf(page, "Connect").click();
    await trace.getByText('devWallet({ impersonateAddress: "0xd8dA…6045" })').waitFor();
    expect(await appOf(page)).toMatch(/0xd8dA…6045[^]*10\.00 ETH[^]*0\.00 ETH[^]*None yet/);

    await stepOf(page, "Deposit").click();
    await trace.getByText("Transaction: 0x4586…1b78").waitFor();
    expect(await appOf(page)).toMatch(/10\.00 ETH[^]*0x4586…1b78[^]*Waiting for the receipt/);

    await stepOf(page, "Verify").click();
    await trace.getByText("0x5FbD…0aa3  1.5 ETH").waitFor();
    expect(await appOf(page)).toMatch(
      /10\.00 → 8\.50 ETH[^]*0\.00 → 1\.50 ETH[^]*0x4586…1b78[^]*Confirmed in block 2/,
    );
    expect(asked).toEqual([]);
  });

  test("starts from the first step once it is in view, and stops when told to", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    expect(await currentStep(page)).toBe("4Verify");
    await page.clock.install();
    await loopOf(page).locator(".loop-stage").scrollIntoViewIfNeeded();
    const pause = loopOf(page).getByRole("button", { name: "Pause the loop" });
    await pause.waitFor();
    await expect.poll(() => currentStep(page)).toBe("1Impersonate");
    await page.clock.runFor(4000);
    await expect.poll(() => currentStep(page)).toBe("2Connect");

    await pause.click();
    await page.clock.runFor(20_000);
    expect(await currentStep(page)).toBe("2Connect");

    // A step that someone picks stays, also when the loop was playing.
    await loopOf(page).getByRole("button", { name: "Play the loop" }).click();
    await stepOf(page, "Deposit").click();
    await page.clock.runFor(20_000);
    expect(await currentStep(page)).toBe("3Deposit");
  });

  test("stands still at the outcome for who prefers reduced motion, until they play it", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, options: STILL });
    await page.clock.install();
    await loopOf(page).locator(".loop-stage").scrollIntoViewIfNeeded();
    await page.clock.runFor(20_000);
    expect(await currentStep(page)).toBe("4Verify");
    const play = loopOf(page).getByRole("button", { name: "Play the loop" });
    await play.click();
    expect(await currentStep(page)).toBe("1Impersonate");
    expect(await loopOf(page).evaluate((node) => node.getAnimations({ subtree: true }))).toEqual(
      [],
    );

    // The preference can also change while it plays.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await loopOf(page).locator(".loop-progress").waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await play.waitFor();
  });
});

/** The sections of the homepage below the playground, by a selector for each. */
const SECTIONS = [".loop", ".pillars", 'section[aria-labelledby="standards"]'];

describe.concurrent("the homepage below the playground", () => {
  test("loads under a strict image policy, and uses no retired name", async ({
    expect,
    onTestFinished,
  }) => {
    const messages: string[] = [];
    const prepare = async (context: BrowserContext): Promise<void> => {
      context.on("console", (message) => {
        if (message.type() === "error") messages.push(message.text());
      });
      await context.route("**/", async (route) => {
        const response = await route.fetch();
        const headers = {
          ...response.headers(),
          "content-security-policy": "img-src 'self' data:",
        };
        await route.fulfill({ response, headers });
      });
    };
    const { page, asked } = await visit("/", { onFinished: onTestFinished, prepare });
    for (const section of SECTIONS) {
      await page.locator(section).scrollIntoViewIfNeeded();
      expect(await page.locator(section).innerText()).not.toMatch(/hostile|burner|—/i);
    }
    expect(messages).toEqual([]);
    expect(asked).toEqual([]);
  });

  test("links each standard to its text, and to our docs about them", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    const links = page.getByRole("region", { name: "Built on open Ethereum standards" });
    const hrefs = await links
      .getByRole("link")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    expect(hrefs).toEqual([
      "/docs/learn/architecture",
      "/docs/learn/capabilities-and-siwe",
      ...[1193, 6963, 5792, 7677, 7702, 4361].map(
        (number) => `https://eips.ethereum.org/EIPS/eip-${number}`,
      ),
    ]);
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
      for (const name of ["Impersonate", "Connect", "Deposit", "Verify"]) {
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
