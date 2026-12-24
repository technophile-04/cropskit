import {
  hungAuthorizedWallet,
  lockedWallet,
  mockWallet,
  wrongChainWallet,
} from "@cropskit/testing";
import { ConnectButton } from "@cropskit/ui";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, onTestFinished, test } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import {
  ALICE_SHORT,
  connectButton,
  dialog,
  expectAccessible,
  hasSlot,
  render,
  settled,
  slot,
} from "./app.tsx";

beforeEach(() => page.viewport(1024, 768));

const row = (name: string | RegExp) => page.getByRole("button", { name });
const styleOf = (name: string): CSSStyleDeclaration => getComputedStyle(slot(name));

/** Adds the app's own CSS to the page for one test. */
function appCss(css: string): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets.push(sheet);
  onTestFinished(() => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
  });
}

function onRoot(className: string): void {
  document.documentElement.classList.add(className);
}

async function openPicker(ui: ReactNode = <ConnectButton />): Promise<void> {
  render(ui, [mockWallet()]);
  await connectButton.click();
  await expect.element(dialog).toBeVisible();
  await settled();
}

describe("a theme", () => {
  test("takes three properties", async () => {
    onRoot("light");
    appCss(
      `:root { --cropskit-primary: #096450; --cropskit-primary-foreground: #fffffe; --cropskit-radius: 4px }`,
    );
    await openPicker();
    expect(styleOf("connect-button")).toMatchObject({
      backgroundColor: "rgb(9, 100, 80)",
      color: "rgb(255, 255, 254)",
      borderRadius: "4px",
    });
    expect(styleOf("connect-modal").borderRadius).toBe("8px");
    await expectAccessible();
  });

  test("comes from shadcn when the app has one, and ours wins over it", async () => {
    onRoot("light");
    appCss(
      `:root { --primary: oklch(0.21 0.006 285.885); --popover: #fffefd; --radius: 0px; --cropskit-popover: #fefefe }`,
    );
    await openPicker();
    expect(styleOf("connect-button")).toMatchObject({
      backgroundColor: "oklch(0.21 0.006 285.885)",
      borderRadius: "0px",
    });
    expect(styleOf("connect-modal").backgroundColor).toBe("rgb(254, 254, 254)");
  });

  test("gives way to any rule of the app", async () => {
    appCss(`button { background-color: rgb(1, 2, 3) }`);
    render(<ConnectButton />, [mockWallet()]);
    await expect.element(connectButton).toBeVisible();
    await settled();
    expect(styleOf("connect-button").backgroundColor).toBe("rgb(1, 2, 3)");
  });

  test("reaches a dialog inside the app's own container", async () => {
    appCss(`.checkout { --cropskit-popover: rgb(250, 251, 252) }`);
    const checkout = document.body.appendChild(document.createElement("div"));
    checkout.className = "checkout";
    onTestFinished(() => checkout.remove());
    await openPicker(<ConnectButton portalContainer={checkout} />);
    expect(checkout.contains(dialog.element())).toBe(true);
    expect(styleOf("connect-modal").backgroundColor).toBe("rgb(250, 251, 252)");
  });

  test.each(["light", "dark"])("has readable contrast everywhere in %s mode", async (scheme) => {
    onRoot(scheme);
    document.body.style.backgroundColor = scheme === "dark" ? "#11131a" : "#f8f9fc";
    render(<ConnectButton />, [mockWallet(), wrongChainWallet()]);
    await connectButton.click();
    await expectAccessible();
    await row("Wrong Chain Wallet").click();
    await row(`${ALICE_SHORT} Wrong network`).click();
    await expect.element(dialog).toHaveAccessibleName("Account");
    await expectAccessible();
    await row("Wrong network. Switch network").click();
    await expectAccessible();
    await row("Back").click();
    await row("Receive address").click();
    await expectAccessible();
  });
});

test("nothing needs an exception from a strict Content Security Policy", async () => {
  const violations: string[] = [];
  const report = ({ violatedDirective, sourceFile, sample }: SecurityPolicyViolationEvent): void =>
    void violations.push(`${violatedDirective} ${sourceFile} ${sample}`);
  document.addEventListener("securitypolicyviolation", report);
  onTestFinished(() => document.removeEventListener("securitypolicyviolation", report));
  // Vite has already injected the stylesheet that an app would link to. From here on, neither a
  // `<style>` nor a `style` attribute would pass.
  const styles = document.querySelectorAll("style").length;
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "style-src 'self'";
  document.head.append(policy);

  const probe = document.createElement("div");
  probe.setAttribute("style", "color: red");
  await expect.poll(() => violations.length).toBe(1);
  violations.length = 0;

  render(<ConnectButton />, [mockWallet()]);
  await connectButton.click();
  await expect.element(dialog).toBeVisible();
  await row("Mock Wallet").click();
  await row(`${ALICE_SHORT} Ethereum`).click();
  await row("Receive address").click();
  await row("Back").click();
  await row("Ethereum. Switch network").click();
  await expect.element(dialog).toHaveAccessibleName("Switch network");
  await settled();
  expect(violations).toEqual([]);
  expect(document.querySelectorAll("style")).toHaveLength(styles);
  expect(hasSlot("network-switcher")).toBe(true);
});

test("nothing moves for a user who asked for less motion", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  onTestFinished(async () => {
    await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  });
  expect(matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
  const moved: string[] = [];
  const note = ({ target }: Event): void =>
    void moved.push(target instanceof Element ? target.outerHTML.slice(0, 80) : "");
  for (const type of ["transitionrun", "animationstart"] as const) {
    document.addEventListener(type, note, true);
    onTestFinished(() => document.removeEventListener(type, note, true));
  }
  render(<ConnectButton />, [hungAuthorizedWallet(), lockedWallet()]);
  await connectButton.click();
  await row("Locked Wallet").click();
  await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
  // Static, but still there.
  expect(slot("progress").getBoundingClientRect().height).toBe(3);
  await row("Choose another wallet").click();
  await settled();
  expect(moved).toEqual([]);
});

test("the page keeps its own layout: we add a button and nothing around it", async () => {
  render(
    <main>
      <ConnectButton />
    </main>,
    [mockWallet()],
  );
  await expect.element(connectButton).toBeVisible();
  const main = document.querySelector("main");
  expect([...(main?.children ?? [])].map(({ tagName }) => tagName)).toEqual(["BUTTON"]);
});
