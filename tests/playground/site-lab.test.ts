import { describe, test } from "vite-plus/test";
import { SCENARIOS } from "../../apps/web/src/components/lab/scenarios.ts";
import { visit } from "./site.ts";

describe.concurrent("the lab of the docs site", () => {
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
});
