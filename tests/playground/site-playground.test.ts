import type { Locator, Page } from "playwright";
import { describe, test } from "vite-plus/test";
import { STYLES } from "../../apps/web/src/components/playground/themes.ts";
import type { Scheme } from "../../apps/web/src/lib/sandbox/themes.ts";
import { installExtension } from "./extension.ts";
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
    await button.getByText("atg.eth").waitFor();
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
    await page.locator('[data-slot="account-panel"]').getByText("atg.eth").waitFor();
    await button.getByText("atg.eth").waitFor();
    expect(await pressed(page)).toEqual(["Account"]);

    // The pressed one puts the panel away, and nothing else.
    await pill(page, "Account").click();
    await page.locator('[data-slot="account-panel"]').waitFor({ state: "detached" });
    expect(await pressed(page)).toEqual([]);
    await button.getByText("atg.eth").waitFor();

    // An edge case is an app of its own, and leaves this one as it was.
    await pill(page, "Declined").click();
    await panel.getByRole("button", { name: "Try again" }).waitFor();
    await pill(page, "Declined").click();
    await button.getByText("atg.eth").waitFor();

    await pill(page, "Connect").click();
    await panel.getByRole("button", { name: "Dev Wallet" }).waitFor();
    await panel.getByRole("button", { name: "Close" }).click();
    await panel.waitFor({ state: "detached" });
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Connect");
    expect(asked).toEqual([]);
  });

  test("leaves the visitor’s own wallet connected, whichever state they look at", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, extensions: [EXTENSION] });
    const button = page.locator('[data-slot="connect-button"]');
    await button.click();
    await page.getByRole("dialog").getByRole("button", { name: "Fern" }).click();
    await button.getByText("0x7099…79C8").waitFor();
    for (const [name, sign] of [
      ["Connect", '[data-slot="connect-panel"][data-view="picker"]'],
      ["QR", '[data-slot="connect-panel"][data-view="qr"]'],
      ["Account", '[data-slot="account-panel"]'],
      ["Declined", '[data-slot="connect-panel"][data-view="error"]'],
    ] as const) {
      await pill(page, name).click();
      await page.locator(sign).waitFor();
      await page.getByText("Your wallet is not used here").waitFor();
      await pill(page, name).click();
      await button.getByText("0x7099…79C8").waitFor();
      expect(await isChosen(page, "Your wallet")).toBe(true);
    }
  });

  test("shows one code at a time, in the page or in the dialog of the button", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    const panel = page.locator('[data-slot="connect-panel"]');
    await page.locator('[data-slot="connect-button"]').waitFor();
    await pill(page, "QR").click();
    await panel.getByRole("button", { name: "Simulate scan" }).waitFor();

    const button = page.locator('[data-slot="connect-button"]');
    await button.click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("button", { name: "Phone QR (demo)" }).click();
    await modal.getByRole("button", { name: "Simulate scan" }).waitFor();
    expect(await panel.count()).toBe(0);
    // Back in the page, it starts over.
    await modal.getByRole("button", { name: "Close" }).click();
    await panel.getByRole("button", { name: "Phone QR (demo)" }).click();
    await panel.getByRole("button", { name: "Simulate scan" }).waitFor();

    await button.click();
    await modal.getByRole("button", { name: "Phone QR (demo)" }).click();
    await modal.getByRole("button", { name: "Simulate scan" }).click();
    await button.getByText("0x7099…79C8").waitFor();
    await page.locator('[data-slot="account-panel"]').getByText("0x7099…79C8").waitFor();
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
    await account.getByText("atg.eth").waitFor();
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
    const sizeOf = async (slot: string) => {
      const box = await button.locator(`[data-slot="${slot}"]`).boundingBox();
      return [box?.width, box?.height];
    };
    const warning = await sizeOf("chain-badge");
    const address = await button.textContent();
    expect(await labLink(page).getAttribute("href")).toBe("/lab");
    await page.getByRole("button", { name: "Switch to Ethereum" }).click();
    await page.locator('[data-slot="connect-button"][data-state="connected"]').waitFor();
    expect(await button.textContent()).toBe(address);
    // The warning is no larger than the logo that takes its place.
    expect(warning).toEqual(await sizeOf("chain-logo"));
    expect(asked).toEqual([]);
  });
});

const style = async (page: Page, name: string): Promise<void> => {
  // The stage loads after the rest of the page, and starts with a button that is not ready.
  const isReady = '[data-state="disconnected"]';
  await page.locator(`:is([data-slot="connect-button"], .command-trigger)${isReady}`).waitFor();
  const styles = page.getByRole("group", { name: "Style" });
  // The header of the site may be in front of it, if the page has scrolled.
  await styles.getByRole("radio", { name, exact: true }).dispatchEvent("click");
  const button = name === "Command" ? ".command-trigger" : '[data-slot="connect-button"]';
  await page.locator(button + isReady).waitFor();
};

describe.concurrent("the Command style", () => {
  test("connects, switches network and disconnects with the keyboard alone", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    await page.locator('[data-slot="connect-button"]').waitFor();
    await style(page, "Command");
    // Nothing of the ready-made components is left on the stage.
    await page.locator(".command-trigger").waitFor();
    expect(await page.locator(".pg-stage [data-cropskit]").count()).toBe(0);

    // Out of sight, the keys open the search of the site, as its header says.
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("dialog").getByPlaceholder("Search").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });

    await page.locator(".command-trigger").scrollIntoViewIfNeeded();
    await page.getByRole("radio", { name: "Command" }).focus();
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog");
    await palette.getByRole("option", { name: "Sandbox Browser" }).waitFor();
    await page.keyboard.type("dev");
    expect(await palette.getByRole("option").allTextContents()).toEqual(["Dev Wallet"]);
    await page.keyboard.press("Enter");
    const trigger = page.locator(".command-trigger");
    await trigger.getByText("atg.eth").waitFor();
    await palette.waitFor({ state: "detached" });
    // The search of the site listens to the same keys, and would be next to it.
    expect(await page.locator('[role="dialog"], dialog').count()).toBe(0);

    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("base");
    await page.keyboard.press("Enter");
    await trigger.getByText("Base").waitFor();
    // Everything is on offer again, and the search still shows that it has the focus.
    const search = palette.getByRole("combobox");
    expect(await search.inputValue()).toBe("");
    await palette.getByRole("option", { name: "Switch to Ethereum" }).waitFor();
    expect(await search.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("solid");
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "detached" });
    // Back to where the keys were pressed.
    expect(await page.evaluate(() => document.activeElement?.getAttribute("value"))).toBe(
      "command",
    );

    await trigger.press("Enter");
    // The last one, which the list wraps around to.
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await trigger.getByText("Connect wallet").waitFor();
    await palette.waitFor({ state: "detached" });
    expect(asked).toEqual([]);
  });

  test("does the same with a click, also in the page", async ({ expect, onTestFinished }) => {
    const { page, asked } = await visit("/", { onFinished: onTestFinished });
    await page.locator('[data-slot="connect-button"]').waitFor();
    await style(page, "Command");
    await page.locator(".command-trigger").click();
    await page.getByRole("dialog").getByRole("option", { name: "Phone QR (demo)" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Simulate scan" }).click();
    await page.locator(".command-trigger").getByText("0x7099…79C8").waitFor();

    await pill(page, "Account").click();
    const palette = page.locator(".command-palette");
    await palette.getByRole("option", { name: "Disconnect" }).click();
    await palette.getByRole("option", { name: "Dev Wallet" }).waitFor();
    expect(await pressed(page)).toEqual(["Connect"]);
    await palette.getByRole("button", { name: "Close" }).click();
    await palette.waitFor({ state: "detached" });
    expect(await pressed(page)).toEqual([]);
    expect(asked).toEqual([]);
  });

  test("connects the visitor’s own extension", async ({ onTestFinished }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, extensions: [EXTENSION] });
    await page.locator('[data-slot="connect-button"]').waitFor();
    await style(page, "Command");
    await page.locator(".command-trigger").click();
    await page.getByRole("dialog").getByRole("option", { name: "Fern" }).click();
    await page.locator(".command-trigger").getByText("0x7099…79C8").waitFor();
  });
});

describe.concurrent("an edge case on the stage", () => {
  test.for(["Dev Wallet", "Phone QR (demo)"])(
    "gives the %s of the sandbox back when it closes",
    async (name, { onTestFinished }) => {
      const { page } = await visit("/", { onFinished: onTestFinished });
      const button = page.locator('[data-slot="connect-button"]');
      const connected = button.and(page.locator('[data-state="connected"]'));
      await button.click();
      await page.getByRole("dialog").getByText(name).click();
      if (name.startsWith("Phone"))
        await page.getByRole("button", { name: "Simulate scan" }).click();
      await connected.waitFor();

      await pill(page, "Declined").click();
      await page.locator('[data-slot="connect-panel"][data-view="error"]').waitFor();
      await pill(page, "Declined").click();
      await connected.waitFor();
    },
  );
});

describe.concurrent("switching network in the Command style", () => {
  test("keeps what one account declined from the next one", async ({ onTestFinished }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, extensions: [EXTENSION] });
    await style(page, "Command");
    const trigger = page.locator(".command-trigger");
    const palette = page.getByRole("dialog");
    await trigger.click();
    await palette.getByRole("option", { name: "Fern" }).click();
    await trigger.getByText("0x7099…79C8").waitFor();
    await palette.waitFor({ state: "detached" });
    await trigger.click();
    await page.evaluate(() => window.fakeExtension?.answers.push("reject"));
    await palette.getByRole("option", { name: "Switch to Base" }).click();
    await palette.getByText("Still on Ethereum.").waitFor();

    await page.evaluate(() =>
      window.fakeExtension?.changeAccount("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"),
    );
    await palette.getByText("0x3C44…93BC on Ethereum", { exact: true }).waitFor();
  });

  test("asks the wallet once, says what went wrong, and stops waiting", async ({
    expect,
    onTestFinished,
  }) => {
    const { page } = await visit("/", { onFinished: onTestFinished, extensions: [EXTENSION] });
    await page.locator('[data-slot="connect-button"]').waitFor();
    await style(page, "Command");
    const trigger = page.locator(".command-trigger");
    const palette = page.getByRole("dialog");
    await trigger.click();
    await palette.getByRole("option", { name: "Fern" }).click();
    await trigger.getByText("0x7099…79C8").waitFor();
    await palette.waitFor({ state: "detached" });
    await trigger.click();

    await page.evaluate(() => window.fakeExtension?.answers.push("reject"));
    await palette.getByRole("option", { name: "Switch to Base" }).click();
    await palette.getByText("Still on Ethereum. The request was declined or cancelled.").waitFor();

    // Nobody answers this one.
    await page.clock.install();
    await palette.getByRole("option", { name: "Switch to Base" }).click();
    const options = palette.getByRole("option");
    await expect.poll(() => options.allTextContents()).toEqual(["Stop waiting"]);
    await palette.getByRole("option", { name: "Stop waiting" }).click();
    await palette.getByRole("option", { name: "Switch to Base" }).click();
    await palette.getByRole("option", { name: "Stop waiting" }).waitFor();
    await page.clock.fastForward("05:01");
    await palette.getByText("The wallet did not answer in time.").waitFor();
    await palette.getByRole("option", { name: "Switch to Base" }).waitFor();
    expect(
      await page.evaluate(() => window.fakeExtension?.prompts.map(({ method }) => method)),
    ).toEqual(Array.from({ length: 3 }, () => "wallet_switchEthereumChain"));
  });
});

describe.concurrent("View code", () => {
  test("shows what the look on the stage takes, and copies it", async ({
    expect,
    onTestFinished,
  }) => {
    const { page, context, asked } = await visit("/", { onFinished: onTestFinished });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const code = page.locator(".pg-code");
    const tab = (name: string): Promise<void> =>
      code.getByRole("button", { name, exact: true }).click();
    const shows = (text: string): Promise<void> => code.getByText(text).first().waitFor();
    await code.getByRole("button", { name: "View code" }).click();

    await shows("--cropskit-radius: 8px;");
    await page.getByRole("radio", { name: "Round" }).check({ force: true });
    await page.getByRole("radio", { name: "Jade" }).check({ force: true });
    await shows("--cropskit-radius: 16px;");
    await shows("--cropskit-primary: #096450;");
    // Until it has its colors, the code has no line breaks to copy.
    await code.locator("pre .line span").first().waitFor();
    await code.getByRole("button", { name: "Copy Text" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      ":root {\n  --cropskit-primary: #096450;\n  --cropskit-primary-foreground: #ffffff;\n  --cropskit-radius: 16px;\n}",
    );
    await tab("shadcn registry");
    await shows("npx @cropskit/cli add ui");

    await style(page, "Monochrome");
    await tab("CSS tokens");
    await shows("--cropskit-border: #000000;");
    await style(page, "Win95");
    await shows('[data-slot="connect-modal"]');
    await style(page, "Slop");
    await shows("--candy");
    await style(page, "Command");
    await shows("useConnectDialog");
    expect(asked).toEqual([]);
  });
});

/** Each state, and what the stage shows once it is there. */
const STATES = {
  Connect: '[data-view="picker"]',
  QR: '[data-view="qr"] [data-slot="demo-scan"]',
  Account: ':is([data-slot="account-panel"], .command-palette[data-view="account"])',
  Locked: '[data-view="pending"]',
  Declined: '[data-view="error"]',
  "Wrong network": ':is([data-state="unsupported-chain"])',
};
const SCHEMES: Scheme[] = ["light", "dark"];
const looks = Object.values(STYLES).flatMap(({ name }) =>
  SCHEMES.map((scheme) => ({ name, scheme })),
);

type Trace = { heights: Set<number>; views: string[]; opacities: Set<string>; pressed: string[] };
declare global {
  interface Window {
    stageTrace?: Trace;
  }
}

/** Writes down what the stage shows after each change to it, painted or not. */
function recordStage(): void {
  const stage = document.querySelector<HTMLElement>(".pg-stage");
  if (!stage) throw new Error("There is no stage.");
  const trace: Trace = { heights: new Set(), views: [], opacities: new Set(), pressed: [] };
  window.stageTrace = trace;
  const record = (): void => {
    trace.heights.add(stage.offsetHeight);
    const buttons = Array.from(
      stage.querySelectorAll<HTMLElement>('[data-slot="connect-button"], .command-trigger'),
      ({ dataset }) => dataset["state"],
    );
    const panels = Array.from(
      stage.querySelectorAll<HTMLElement>(
        '[data-slot="connect-panel"], [data-slot="account-panel"], .command-palette',
      ),
      ({ dataset }) => dataset["view"],
    );
    const view = `${buttons.join("+") || "no button"}, ${panels.join("+") || "no panel"}`;
    if (trace.views.at(-1) !== view) trace.views.push(view);
    const label = stage.querySelector('[data-slot="label"]');
    if (label) trace.opacities.add(getComputedStyle(label).opacity);
  };
  record();
  new MutationObserver(record).observe(stage, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  const states = document.querySelector(".pg-states");
  if (!states) throw new Error("There are no states.");
  new MutationObserver(() => {
    const names = Array.from(
      states.querySelectorAll('[aria-pressed="true"]'),
      ({ textContent }) => textContent,
    );
    trace.pressed.push(names.join("+"));
  }).observe(states, { subtree: true, attributeFilter: ["aria-pressed"] });
}

describe.concurrent("the way from one state to the next", () => {
  test.for(["Default", "Command"])(
    "goes straight there, in the %s style",
    async (name, { expect, onTestFinished }) => {
      const { page, asked } = await visit("/", { onFinished: onTestFinished });
      await style(page, name);
      await page.evaluate(recordStage);
      const seen: [string, string[]][] = [];
      for (const state of [
        "Connect",
        "Account",
        "Locked",
        "Declined",
        "Wrong network",
        "Connect",
        "Account",
        "QR",
        "Account",
        "Wrong network",
        "QR",
        "Declined",
        "Account",
        "Connect",
        "QR",
      ] as const) {
        // All but the last one, which is where this step starts.
        await page.evaluate(() =>
          window.stageTrace?.views.splice(0, window.stageTrace.views.length - 1),
        );
        await pill(page, state).click();
        await page.locator(`.pg-stage ${STATES[state]}`).first().waitFor();
        seen.push([state, await page.evaluate(() => window.stageTrace?.views ?? [])]);
      }

      // Nothing below the stage moves.
      expect(await page.evaluate(() => window.stageTrace?.heights.size)).toBe(1);
      expect(await page.evaluate(() => window.stageTrace?.pressed)).toEqual(
        seen.map(([state]) => state),
      );
      const picker = "disconnected, picker";
      const account = "connected, account";
      const wrong = "unsupported-chain, account";
      const declined = ["disconnected, pending", "disconnected, error"];
      // Each step starts from the state before it, and has nothing in between.
      expect(seen).toEqual([
        ["Connect", ["disconnected, no panel", picker]],
        ["Account", [picker, account]],
        ["Locked", [account, "disconnected, pending"]],
        ["Declined", declined],
        ["Wrong network", ["disconnected, error", wrong]],
        ["Connect", [wrong, picker]],
        ["Account", [picker, account]],
        ["QR", [account, "disconnected, qr"]],
        ["Account", ["disconnected, qr", account]],
        ["Wrong network", [account, wrong]],
        ["QR", [wrong, "disconnected, qr"]],
        ["Declined", ["disconnected, qr", ...declined]],
        ["Account", ["disconnected, error", account]],
        ["Connect", [account, picker]],
        ["QR", [picker, "disconnected, qr"]],
      ]);
      expect(asked).toEqual([]);
    },
  );
});

/** Clicks on states faster than a wallet can follow. */
const hurry = (page: Page, names: readonly string[], gapMs: number): Promise<void> =>
  page.evaluate(
    async ([wanted, gap]) => {
      const pills = Array.from(document.querySelectorAll<HTMLElement>(".pg-states button"));
      for (const name of wanted) {
        pills.find(({ textContent }) => textContent === name)?.click();
        // React renders a click in a microtask, which leaves the wallet no time at all.
        await new Promise<void>((resolve) => {
          if (gap === 0) queueMicrotask(resolve);
          else setTimeout(resolve, gap);
        });
      }
    },
    [names, gapMs] as const,
  );

describe.concurrent("a visitor in a hurry", () => {
  test.for([
    ["Account", "QR", "Account"],
    ["Connect", "Account", "QR"],
    ["Account", "Connect", "Account"],
    ["Connect", "Account", "Connect"],
    ["Account", "Locked", "Account", "Connect"],
    ["Connect", "Account", "Wrong network", "QR"],
  ] as const)("ends up at the last of %s", async (names, { expect, onTestFinished }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    await page.locator('[data-slot="connect-button"][data-state="disconnected"]').waitFor();
    const last = names.at(-1) ?? "Connect";
    for (const gapMs of [0, 1, 4, 10]) {
      await pill(page, names[0]).click();
      await page.locator(`.pg-stage ${STATES[names[0]]}`).first().waitFor();
      await hurry(page, names.slice(1), gapMs);
      await page.locator(".pg-stage [inert]").first().waitFor({ state: "detached" });
      // Whatever a wallet still had to say is in by then.
      await page.waitForTimeout(250);
      expect([gapMs, await pressed(page)]).toEqual([gapMs, [last]]);
      expect(await page.locator(`.pg-scene > ${STATES[last]}`).count()).toBe(1);
      // Out of the way, for the next round.
      await pill(page, "Declined").click();
      await page.locator(`.pg-stage ${STATES.Declined}`).waitFor();
    }
  });

  test("does not see the stage start over", async ({ expect, onTestFinished }) => {
    const { page } = await visit("/", {
      onFinished: onTestFinished,
      // As soon as there is a button on the stage, and before its app is done with anything.
      prepare: async (context) => {
        await context.addInitScript(`
          const record = ${String(recordStage)};
          new MutationObserver((_, observer) => {
            if (!document.querySelector('.pg-stage [data-slot="connect-button"]')) return;
            observer.disconnect();
            record();
            for (const pill of document.querySelectorAll(".pg-states button"))
              if (pill.textContent === "Locked") pill.click();
          }).observe(document, { subtree: true, childList: true });
        `);
      },
    });
    await page.locator(`.pg-stage ${STATES.Locked}`).waitFor();
    const [first, ...others] = await page.evaluate(() => window.stageTrace?.views ?? []);
    expect(first).toBe("loading, no panel");
    expect(others.filter((view) => !view.startsWith("disconnected, "))).toEqual([]);
    expect(others.at(-1)).toBe("disconnected, pending");
  });
});

/** A visitor whose own wallet is connected, and takes its time from now on. */
const openSlow = async (
  styleName: string,
  onFinished: (cleanUp: () => Promise<void>) => void,
): Promise<Page> => {
  const { page } = await visit("/", { onFinished, extensions: [EXTENSION] });
  await style(page, styleName);
  const button = page.locator('[data-slot="connect-button"], .command-trigger');
  await button.click();
  await page.getByRole("dialog").getByText("Fern").click();
  await button.getByText("0x7099…79C8").waitFor();
  // Longer than the stage waits. The kit asks twice, and gives up on a wallet after 3 seconds.
  await page.evaluate(() => {
    if (window.fakeExtension) window.fakeExtension.accountsDelayMs = 1_200;
  });
  return page;
};
const focused = (page: Page): Promise<string | null | undefined> =>
  page.evaluate(() => document.activeElement?.textContent);

describe.concurrent("a stage that waits for a slow wallet", () => {
  test("cannot be used, and leaves the focus alone", async ({ expect, onTestFinished }) => {
    const page = await openSlow("Default", onTestFinished);
    await pill(page, "QR").click();
    const scan = page.locator('.pg-stage [data-slot="demo-scan"]');
    await scan.waitFor();
    await scan.focus();
    await page.locator('.pg-stage [data-slot="connect-panel"] [data-slot="close"]').click();
    expect(await scan.evaluate((node) => node.closest("[inert]") !== null)).toBe(true);
    expect(await focused(page)).toBe("QR");
    await scan.waitFor({ state: "detached" });
    // It shows that it is still waiting, and then who came back.
    const button = page.locator('[data-slot="connect-button"]');
    await button.getByText("0x7099…79C8").waitFor();
    expect(await page.locator(".pg-stage [inert]").count()).toBe(0);
    expect(await focused(page)).toBe("QR");
  });

  test("leaves the keys to the page in the Command style", async ({ expect, onTestFinished }) => {
    const page = await openSlow("Command", onTestFinished);
    await pill(page, "Declined").click();
    await page.locator(`.pg-stage ${STATES.Declined}`).waitFor();
    await pill(page, "Declined").click();
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("dialog").getByPlaceholder("Search").waitFor();
    expect(await page.locator(".pg-stage dialog").count()).toBe(0);
  });

  test("does not take the last state for the next one", async ({ expect, onTestFinished }) => {
    const page = await openSlow("Default", onTestFinished);
    await pill(page, "Declined").click();
    await page.locator(`.pg-stage ${STATES.Declined}`).waitFor();
    await page.evaluate(recordStage);
    await pill(page, "Declined").click();
    await pill(page, "Account").click();
    await page.locator(`.pg-stage ${STATES.Account}`).waitFor();
    expect(await page.evaluate(() => window.stageTrace?.pressed)).toEqual(["", "Account"]);
  });
});

describe.concurrent("another app on the stage", () => {
  test("takes over the focus of the last one", async ({ expect, onTestFinished }) => {
    const { page } = await visit("/", { onFinished: onTestFinished });
    const button = page.locator('[data-slot="connect-button"][data-state="disconnected"]');
    const hasFocus = () => button.evaluate((node) => node === document.activeElement);
    await button.focus();
    // An extension that wakes up late.
    await page.evaluate(installExtension, EXTENSION);
    await expect.poll(() => isChosen(page, "Your wallet")).toBe(true);
    await page.locator(".pg-stage [inert]").first().waitFor({ state: "detached" });
    expect(await hasFocus()).toBe(true);
  });

  test("does not make a button blink that says the same", async ({ expect, onTestFinished }) => {
    const { page } = await open("Locked", onTestFinished);
    await page.locator(`.pg-stage ${STATES.Locked}`).waitFor();
    const label = page.locator('[data-slot="connect-button"] [data-slot="label"]');
    await expect.poll(() => label.evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
    await page.evaluate(recordStage);
    await pill(page, "Declined").click();
    await page.locator(`.pg-stage ${STATES.Declined}`).waitFor();
    expect(await page.evaluate(() => [...(window.stageTrace?.opacities ?? [])])).toEqual(["1"]);
  });
});

describe.concurrent("every state on the stage", () => {
  test.for(looks)(
    "is accessible and fits a small phone in $name, $scheme",
    async ({ name, scheme }, { expect, onTestFinished }) => {
      const { page, asked } = await visit("/", {
        onFinished: onTestFinished,
        options: { colorScheme: scheme, viewport: { width: 320, height: 800 } },
      });
      await style(page, name);
      const found: Record<string, string[]> = { button: await auditOf(page, "#playground") };
      const heightOf = () => page.locator(".pg-stage").evaluate((node) => node.clientHeight);
      const height = await heightOf();
      for (const [state, sign] of Object.entries(STATES)) {
        await pill(page, state).click();
        await page.locator(`.pg-stage ${sign}`).first().waitFor();
        found[state] = await auditOf(page, "#playground");
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > 320) found[state].push(`The page is ${width}px wide.`);
        const grown = (await heightOf()) - height;
        if (grown !== 0) found[state].push(`The controls below moved by ${grown}px.`);
      }
      expect(Object.entries(found).filter(([, problems]) => problems.length > 0)).toEqual([]);
      expect(asked).toEqual([]);
    },
  );
});
