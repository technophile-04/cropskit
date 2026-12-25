import type { Locator, Page } from "playwright";
import { describe, test } from "vite-plus/test";
import { type Scheme, THEMES } from "../../apps/web/src/components/playground/themes.ts";
import { auditOf, visit } from "./site.ts";

const EXTENSION = { name: "Fern", rdns: "org.example.fern", allFrames: true };

const isChosen = (page: Page, name: string): Promise<boolean> =>
  page.getByRole("radio", { name, exact: true }).isChecked();

const pill = (page: Page, name: string): Locator =>
  page.locator(".pg-states").getByRole("button", { name, exact: true });
const pressed = (page: Page): Promise<string[]> =>
  page.locator('.pg-states [aria-pressed="true"]').allTextContents();
const labLink = (page: Page): Locator => page.locator(".pg-states").getByRole("link");

/** A state on the stage of a visitor with an extension. */
const open = async (name: string, onFinished: (cleanUp: () => Promise<void>) => void) => {
  const { page, asked } = await visit("/", { onFinished, extensions: [EXTENSION] });
  await page.locator('[data-slot="connect-button"]').waitFor();
  await pill(page, name).click();
  return { page, asked };
};

describe.concurrent("the playground of the homepage", () => {
  test("asks nobody anything, and offers sandbox wallets to a browser without any", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    const button = page.getByRole("button", { name: "Connect wallet" });
    await button.waitFor();
    expect(await isChosen(page, "Sandbox")).toBe(true);
    await page.getByText("Click to open the Connect Modal").waitFor();

    await button.click();
    await page.getByRole("dialog").getByRole("button", { name: "Dev Wallet" }).waitFor();
    expect(asked).toEqual([]);
  });

  test("starts with the visitor’s own wallets where an extension announces itself", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", {
      onFinished: onTestFinished,
      extensions: [EXTENSION],
    });
    const button = page.getByRole("button", { name: "Connect wallet" });
    await button.waitFor();
    expect(await isChosen(page, "Your wallet")).toBe(true);

    await button.click();
    await page.getByRole("dialog").getByRole("button", { name: "Fern" }).waitFor();
    expect(asked).toEqual([]);
  });

  test("goes from the button to an account and back, and says what to click next", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    const button = page.locator('[data-slot="connect-button"]');
    await button.click();
    await page.getByRole("button", { name: "Dev Wallet" }).click();
    await button.getByText("vitalik.eth").waitFor();
    const cue = page.getByText("Click to inspect Account, Receive QR & Switch Network");
    await cue.waitFor();

    await button.click();
    const account = page.getByRole("dialog", { name: "Account" });
    await account.getByText("0.00414 ETH").waitFor();
    await cue.waitFor({ state: "hidden" });
    await account.getByRole("button", { name: "Disconnect" }).click();
    await page.getByRole("button", { name: "Connect wallet" }).waitFor();
    expect(asked).toEqual([]);
  });

  test("scans the pairing code of the sandbox, in the dialog and in the page", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page.getByRole("button", { name: "Phone QR (demo)" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Simulate scan" }).click();
    const button = page.locator('[data-slot="connect-button"][data-state="connected"]');
    await button.getByText("0x7099…79C8").waitFor();

    // Whoever is connected already has to go before there is a code to show.
    await pill(page, "QR").click();
    const panel = page.locator('[data-slot="connect-panel"][data-view="qr"]');
    await panel.getByRole("button", { name: "Simulate scan" }).click();
    await page.locator('[data-slot="account-panel"]').getByText("0x7099…79C8").waitFor();
    await expect.poll(() => pressed(page)).toEqual(["Account"]);
    expect(asked).toEqual([]);
  });

  test("shows the flow in the page, below a button that keeps up with it", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    const panel = page.locator('[data-slot="connect-panel"]');
    const button = page.locator('[data-slot="connect-button"]');
    await button.waitFor();

    await pill(page, "Connect").click();
    await panel.getByRole("button", { name: "Dev Wallet" }).click();
    await page.locator('[data-slot="account-panel"]').getByText("vitalik.eth").waitFor();
    await button.getByText("vitalik.eth").waitFor();
    expect(await pressed(page)).toEqual(["Account"]);

    // The pressed one puts the panel away, and nothing else.
    await pill(page, "Account").click();
    await page.locator('[data-slot="account-panel"]').waitFor({ state: "detached" });
    expect(await pressed(page)).toEqual([]);
    await button.getByText("vitalik.eth").waitFor();

    await pill(page, "Connect").click();
    await panel.getByRole("button", { name: "Dev Wallet" }).waitFor();
    await panel.getByRole("button", { name: "Close" }).click();
    await panel.waitFor({ state: "detached" });
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Connect");
    expect(asked).toEqual([]);
  });

  test("has an account to show without anyone connecting first", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", {
      onFinished: onTestFinished,
      extensions: [EXTENSION],
    });
    await page.locator('[data-slot="connect-button"]').waitFor();
    await pill(page, "Account").click();
    const account = page.locator('[data-slot="account-panel"]');
    await account.getByText("vitalik.eth").waitFor();
    // Their extension did not hear of it.
    expect(await page.evaluate(() => window.fakeExtension?.prompts)).toEqual([]);
    expect(await isChosen(page, "Sandbox")).toBe(true);
    await page.getByText("Your wallet is not used here").waitFor();

    await account.getByRole("button", { name: "Close" }).click();
    expect(await isChosen(page, "Your wallet")).toBe(true);
    expect(asked).toEqual([]);
  });
});

describe.concurrent("an edge case in the playground", () => {
  test("Locked hints at a prompt that nobody sees, and goes back", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await open("Locked", onTestFinished);
    const panel = page.locator('[data-slot="connect-panel"]');
    await panel.getByText("Still waiting?").waitFor();
    expect(await isChosen(page, "Sandbox")).toBe(true);
    await page.getByText("Your wallet is not used here").waitFor();
    expect(await labLink(page).getAttribute("href")).toBe("/lab");

    await panel.getByRole("button", { name: "Back" }).click();
    await panel.getByRole("button", { name: "Locked Wallet" }).waitFor();
    await pill(page, "Locked").click();
    await panel.waitFor({ state: "detached" });
    expect(await isChosen(page, "Your wallet")).toBe(true);
    expect(asked).toEqual([]);
  });

  test("Declined asks the same wallet again", async ({ expect, onTestFinished }) => {
    const { page, asked } = await open("Declined", onTestFinished);
    const failed = page.locator('[data-slot="connect-panel"][data-error-code="E_USER_REJECTED"]');
    await failed.getByRole("button", { name: "Try again" }).click();
    await page.locator('[data-slot="connect-panel"][data-view="pending"]').waitFor();
    await failed.waitFor();
    expect(await labLink(page).getAttribute("href")).toBe("/lab");
    expect(asked).toEqual([]);
  });

  test("Wrong network switches without dropping the wallet", async ({ expect, onTestFinished }) => {
    const { page, asked } = await open("Wrong network", onTestFinished);
    const button = page.locator('[data-slot="connect-button"]');
    await page.locator('[data-slot="connect-button"][data-state="unsupported-chain"]').waitFor();
    const address = await button.textContent();
    expect(await labLink(page).getAttribute("href")).toBe("/lab");
    await page.getByRole("button", { name: "Switch to Ethereum" }).click();
    await page.locator('[data-slot="connect-button"][data-state="connected"]').waitFor();
    expect(await button.textContent()).toBe(address);
    expect(asked).toEqual([]);
  });
});

/** Each state, and what the stage shows once it is there. */
const STATES = {
  Connect: '[data-view="picker"]',
  QR: '[data-view="qr"] [data-slot="demo-scan"]',
  Account: '[data-slot="account-panel"] [data-slot="ens"]',
  Locked: '[data-view="pending"] [data-slot="status"]',
  Declined: '[data-slot="retry"]',
  "Wrong network": '[data-slot="switch-network"]',
};
const SCHEMES: Scheme[] = ["light", "dark"];
const looks = Object.values(THEMES).flatMap(({ name }) =>
  SCHEMES.map((scheme) => ({ name, scheme })),
);

describe.concurrent("every state on the stage", () => {
  test.for(looks)(
    "is accessible and fits a small phone in $name, $scheme",
    async ({ name, scheme }, { expect, onTestFinished }) => {
      const { page, asked } = await visit("/", {
        onFinished: onTestFinished,
        options: { colorScheme: scheme, viewport: { width: 320, height: 800 } },
      });
      const themes = page.getByRole("group", { name: "Theme" });
      await themes.getByRole("radio", { name, exact: true }).check({ force: true });
      const found: Record<string, string[]> = { button: await auditOf(page, "#playground") };
      for (const [state, sign] of Object.entries(STATES)) {
        await pill(page, state).click();
        await page.locator(`.pg-stage ${sign}`).first().waitFor();
        found[state] = await auditOf(page, "#playground");
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > 320) found[state].push(`The page is ${width}px wide.`);
      }
      expect(Object.entries(found).filter(([, problems]) => problems.length > 0)).toEqual([]);
      expect(asked).toEqual([]);
    },
  );
});
