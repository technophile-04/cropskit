import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Locator } from "playwright";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { bundleExtension, EXTENSION, serve, visit } from "./browser.ts";
import { exec, packAll, pnpm, repo, TARBALLS } from "./pack.ts";

const shadcn = join(repo, "node_modules/.bin/shadcn");
let workDir: string;
let browser: Browser;
let extension: string;

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "cropskit-registry-"));
  await Promise.all([
    packAll(workDir),
    exec(shadcn, "build", "--output", join(workDir, "registry")),
  ]);
  [browser, extension] = await Promise.all([chromium.launch(), bundleExtension()]);
});
afterAll(async () => {
  await browser.close();
  await rm(workDir, { recursive: true, force: true });
});

/** An app as `shadcn init` leaves it, plus our block, added the way a user adds it. */
async function build(style: string): Promise<string> {
  const app = join(workDir, style);
  await cp(join(repo, "tests/tarball/fixtures/shadcn"), app, { recursive: true });
  const config = await readFile(join(app, "components.json"), "utf8");
  await writeFile(join(app, "components.json"), config.replace("base-nova", style));
  for (const tarball of TARBALLS) await cp(join(workDir, tarball), join(app, tarball));
  await pnpm(app, "install", "--no-frozen-lockfile");
  await exec(shadcn, "add", join(workDir, "registry/cropskit-connect.json"), "--yes", "--cwd", app);
  await pnpm(app, "exec", "vite", "build");
  await exec(process.execPath, join(repo, "scripts/check-types.ts"), app);
  return app;
}

const styleOf = (element: Locator, property: string): Promise<string> =>
  element.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

describe.concurrent("the shadcn registry", () => {
  test.for(["base-nova", "radix-nova"])(
    "installs in a %s app, takes its theme and connects a wallet",
    async (style, { expect: check, onTestFinished }) => {
      const url = await serve(await build(style), ["vite", "preview"], onTestFinished);
      const { page, complaints } = await visit(browser, url, extension, onTestFinished);
      const slot = (name: string): Locator => page.locator(`[data-slot="${name}"]`);

      // The kit in the header and the block in the page, both in the app's own colors.
      for (const area of ["header", "main"]) {
        const button = page.locator(area).getByRole("button", { name: "Connect wallet" });
        await button.waitFor();
        // It fades in from the placeholder.
        await check
          .poll(() => styleOf(button, "background-color"), { message: area })
          .toBe("rgb(154, 52, 18)");
        expect(await styleOf(button, "border-top-left-radius"), area).toBe("3px");
        await button.click();
        await slot("connect-modal").waitFor();
        expect(await styleOf(slot("connect-modal"), "background-color")).toBe("rgb(255, 253, 250)");
        expect(await slot("connect-modal").getAttribute("data-view")).toBe("picker");
        await page.keyboard.press("Escape");
        await slot("connect-modal").waitFor({ state: "detached" });
        await check
          .poll(() => button.evaluate((node) => node === document.activeElement))
          .toBe(true);
      }

      const block = page.locator("main");
      await block.getByRole("button", { name: "Connect wallet" }).click();
      await slot("wallet-option").filter({ hasText: EXTENSION.name }).click();
      await slot("connect-modal").waitFor({ state: "detached" });
      const account = block.getByRole("button", { name: /0xf39F…2266/ });
      await block.getByText("You’re on Ethereum").waitFor();
      await block.getByRole("button", { name: "Switch to Base" }).click();
      await block.locator("[data-network-status=supported]").getByText("Base").waitFor();
      await slot("network-switcher").waitFor({ state: "detached" });

      await account.click();
      await slot("receive").click();
      await slot("receive-qr").waitFor();
      await slot("back").click();
      await slot("disconnect").click();
      await block.getByRole("button", { name: "Connect wallet" }).waitFor();
      // The scroll lock in the app's own Radix dialog adds this `<style>`. Any other one is ours.
      const scrollLock = "sha256-nzTgYzXYDNe6BAHiiI7NNlfK8n/auuOAhh2t92YvuXo=";
      const isScrollLock = (complaint: string): boolean =>
        style === "radix-nova" && complaint.includes(scrollLock);
      expect(complaints.filter((complaint) => !isScrollLock(complaint))).toEqual([]);
    },
  );
});
