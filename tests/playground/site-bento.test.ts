import { inject, test } from "vite-plus/test";
import { auditOf, newPage, visit } from "./site.ts";

test("the local mint example goes from a funded burner wallet to a contract read", async ({
  expect,
  onTestFinished,
}) => {
  const { page, asked } = await visit("/", { onFinished: onTestFinished });
  const section = page.getByRole("region", { name: "What you get" });
  expect(await section.getByRole("heading").allTextContents()).toEqual([
    "A burner wallet for you and your coding agent.",
    "Customizable UI you can own",
    "Reliable on wagmi v3 by default",
  ]);
  const steps = section.getByRole("listitem");
  expect(await steps.allTextContents()).toEqual([
    expect.stringContaining("cropskit dev fund"),
    expect.stringContaining("mint()"),
    expect.stringContaining("balanceOf"),
  ]);
  expect(asked).toEqual([]);
});

test("the button illustration inherits the selected radius and color without opening a wallet", async ({
  expect,
  onTestFinished,
}) => {
  const { page, asked } = await visit("/", { onFinished: onTestFinished });
  const section = page.getByRole("region", { name: "What you get" });
  expect(await section.innerText()).not.toMatch(/--primary|--radius|\drem|#[0-9a-f]{6}/i);
  expect(await section.getByRole("group", { name: "Color" }).isVisible()).toBe(true);
  const shape = section.getByRole("group", { name: "Shape" });
  expect(await shape.getByRole("radio", { name: "Sharp" }).isChecked()).toBe(true);
  const sample = section.getByRole("img", { name: "Connect wallet" });
  const button = page.getByRole("button", { name: "Connect wallet", exact: true });
  const icon = await button.locator("svg path").getAttribute("d");
  expect(await sample.locator("svg path").getAttribute("d")).toBe(icon);
  const look = () =>
    sample.evaluate((node) => {
      const { backgroundColor, borderRadius, clipPath } = getComputedStyle(node);
      return { backgroundColor, borderRadius, clipPath };
    });
  const sharp = await look();
  expect(sharp.borderRadius).toBe("0px");
  expect(sharp.clipPath).toContain("8px");
  await shape.getByRole("radio", { name: "Soft" }).check();
  expect(await look()).toMatchObject({ borderRadius: "8px", clipPath: "none" });
  await page.keyboard.press("ArrowRight");
  expect(await look()).toMatchObject({ borderRadius: "32px", clipPath: "none" });
  await section.getByRole("radio", { name: "Green" }).check();
  await expect.poll(async () => (await look()).backgroundColor).not.toBe(sharp.backgroundColor);
  expect(await page.getByRole("dialog").count()).toBe(0);
  expect(asked).toEqual([]);
});

const policy = "style-src 'self'; img-src 'self' data:";
const root = 'section[aria-label="What you get"]';

test("the server sends the illustrations without inline styles", async ({
  expect,
  onTestFinished,
}) => {
  const url = inject("site") + "/";
  const page = await newPage({ javaScriptEnabled: false });
  onTestFinished(() => page.close());
  await page.route(url, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": policy },
    });
  });
  await page.goto(url);
  const section = page.locator(root);
  expect(await section.getByRole("img", { name: "Connect wallet" }).isVisible()).toBe(true);
  expect(await section.getByRole("img", { name: /one wagmi store/ }).isVisible()).toBe(true);
  expect(await section.locator("style, [style]").count()).toBe(0);
  expect(await section.getAttribute("style")).toBeNull();
});

const screens = [
  { width: 320, colorScheme: "light" },
  { width: 390, colorScheme: "dark" },
  { width: 1440, colorScheme: "light" },
  { width: 1440, colorScheme: "dark" },
] as const;

test.for(screens)(
  "the illustrations fit at $width in $colorScheme with reduced motion and a strict CSP",
  async ({ width, colorScheme }, { expect, onTestFinished }) => {
    const errors: string[] = [];
    const { page, asked } = await visit("/", {
      onFinished: onTestFinished,
      options: { viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce" },
      prepare: async (context) => {
        context.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
      },
    });
    // The navigation and playground ship inline styles of their own. Enforce the policy for
    // interactions after hydration, and check the original markup separately above.
    await page.evaluate((content) => {
      const meta = document.createElement("meta");
      meta.httpEquiv = "Content-Security-Policy";
      meta.content = content;
      document.head.append(meta);
    }, policy);
    const section = page.locator(root);
    await page.waitForLoadState("networkidle");
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await section.scrollIntoViewIfNeeded();
    expect(await auditOf(page, root)).toEqual([]);
    await section.getByRole("radio", { name: "Green" }).check();
    await section.getByRole("radio", { name: "Pill" }).check();
    expect(await section.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await section.locator("style, [style]").count()).toBe(0);
    expect(await section.getAttribute("style")).toBeNull();
    expect(await auditOf(page, root)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(asked).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  },
);
