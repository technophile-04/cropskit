import type { Page } from "playwright";
import { describe, test } from "vite-plus/test";
import { SCENARIOS } from "../../apps/web/src/components/lab/scenarios.ts";
import { visit } from "./site.ts";

const titleOf = (page: Page) => page.locator(".lab-report h2").textContent();
const picked = (page: Page) => page.locator(".lab-list input:checked").getAttribute("value");

describe.concurrent("the lab of the docs site", () => {
  test("plays itself without taking the focus or scrolling a small phone", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/lab", {
      onFinished: onTestFinished,
      options: { viewport: { width: 320, height: 640 } },
    });
    const status = page.locator(".lab-report [role=status]");
    await expect.poll(() => status.textContent(), { timeout: 20_000 }).toMatch(/checks passed/);
    expect(await page.evaluate(() => [scrollY, document.activeElement?.tagName])).toEqual([
      0,
      "BODY",
    ]);
  });

  test.for(Object.values(SCENARIOS))(
    "passes every check of “$name”",
    async ({ name, checks }, { expect, onTestFinished }) => {
      const { page, asked } = await visit("/lab", { onFinished: onTestFinished });
      await page.getByRole("radio", { name }).check({ force: true });
      await page.getByRole("heading", { name, exact: true }).waitFor();
      const passed = `${checks.length} of ${checks.length} checks passed`;
      const status = page.locator(".lab-report [role=status]");
      await expect.poll(() => status.textContent(), { timeout: 20_000 }).toMatch(/checks passed/);
      const lines = await page.locator(".lab-checks > li").allTextContents();
      expect(await status.textContent(), lines.join("\n")).toBe(passed);
      expect(asked).toEqual([]);
    },
  );

  test("opens on the scenario that a link names, and plays that one", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/lab?scenario=ghost", { onFinished: onTestFinished });
    await expect.poll(() => titleOf(page)).toBe(SCENARIOS.ghost.name);
    expect(await picked(page)).toBe("ghost");
    const status = page.locator(".lab-report [role=status]");
    await expect.poll(() => status.textContent(), { timeout: 20_000 }).toBe("3 of 3 checks passed");
    await page.getByRole("button", { name: "Run again" }).click();
    await expect.poll(() => status.textContent()).toBe("");
    expect(await titleOf(page)).toBe(SCENARIOS.ghost.name);
    expect(new URL(page.url()).search).toBe("?scenario=ghost");
  });

  test.for(["", "?scenario=nope", "?scenario=toString", "?scenario=1", "?scenario"])(
    "falls back to the first scenario for “%s”",
    async (search, { expect, onTestFinished }) => {
      const { page } = await visit(`/lab${search}`, { onFinished: onTestFinished });
      await page.getByRole("button", { name: "Run again" }).waitFor();
      expect(await titleOf(page)).toBe(SCENARIOS.hung.name);
      expect(await picked(page)).toBe("hung");
    },
  );

  test("puts the picked scenario in the URL, without a history entry or a jump", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/lab", {
      onFinished: onTestFinished,
      options: { viewport: { width: 390, height: 640 } },
    });
    const pick = (name: string) => page.getByRole("radio", { name }).check({ force: true });
    await page.getByRole("radio", { name: SCENARIOS.ghost.name }).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => [history.length, scrollY]);
    expect(before[1]).toBeGreaterThan(0);
    await pick(SCENARIOS.locked.name);
    await page.waitForURL("**/lab?scenario=locked");
    await pick(SCENARIOS.ghost.name);
    await page.waitForURL("**/lab?scenario=ghost");
    await expect.poll(() => titleOf(page)).toBe(SCENARIOS.ghost.name);
    expect(await page.evaluate(() => [history.length, scrollY])).toEqual(before);
  });
});
