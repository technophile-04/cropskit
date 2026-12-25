import {
  hungAuthorizedWallet,
  lockedWallet,
  mockWallet,
  rejectingWallet,
  wrongChainWallet,
} from "@cropskit/testing";
import { AccountPanel, ConnectButton, ConnectPanel } from "@cropskit/ui";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, onTestFinished, test } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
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
import { phone } from "./phone.ts";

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
    await row(`${ALICE_SHORT} Unsupported network`).click();
    await expect.element(dialog).toHaveAccessibleName("Account");
    await expectAccessible();
    await row("Unsupported network. Switch network").click();
    await expectAccessible();
    await row("Back").click();
    await row("Receive address").click();
    await expectAccessible();
  });
});

/** What is there this far in from the bottom right corner of a control. */
function inCorner(name: string, inset: number): Element | null {
  const { right, bottom } = slot(name).getBoundingClientRect();
  return document.elementFromPoint(right - inset, bottom - inset);
}
/** Whether a corner of 8 px is cut at 45°. A round one of the same size still has this point. */
const isCut = (name: string): boolean => !slot(name).contains(inCorner(name, 3));

const SHARP = ":root { --cropskit-radius: 0px }";

describe("the shape", () => {
  test("has soft corners when the app sets none", async () => {
    render(<ConnectButton />, [mockWallet()]);
    await expect.element(connectButton).toBeVisible();
    await settled();
    expect(styleOf("connect-button").borderRadius).toBe("8px");
    expect(isCut("connect-button")).toBe(false);
    await connectButton.click();
    await settled();
    expect(styleOf("connect-modal").borderRadius).toBe("16px");
  });

  test("is square at 0px, and the one thing to do has a corner cut", async () => {
    appCss(SHARP);
    render(<ConnectButton />, [rejectingWallet()]);
    await expect.element(connectButton).toBeVisible();
    expect(styleOf("connect-button").borderRadius).toBe("0px");
    expect(isCut("connect-button")).toBe(true);
    await connectButton.click();
    await settled();
    expect(styleOf("connect-modal").borderRadius).toBe("0px");
    expect(isCut("wallet-option")).toBe(false);
    await row("Rejecting Wallet").click();
    await expect.element(row("Try again")).toBeVisible();
    await settled();
    expect(isCut("retry")).toBe(true);
    await expectAccessible();
  });

  test("is whole once the user is connected", async () => {
    appCss(SHARP);
    render(<ConnectButton />, [mockWallet()]);
    await connectButton.click();
    await row("Mock Wallet").click();
    await expect.element(row(`${ALICE_SHORT} Ethereum`)).toBeVisible();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(isCut("connect-button")).toBe(false);
  });

  test.each([
    "--radius: 0.5rem",
    "--cropskit-radius: 1px",
    "--cropskit-radius: 0px; --cropskit-cut: 0px",
    "--radius: 50%",
  ])("is whole in an app with %s", async (declaration) => {
    appCss(`:root { ${declaration} }`);
    render(<ConnectButton />, [mockWallet()]);
    await expect.element(connectButton).toBeVisible();
    await settled();
    const { right, bottom, height } = slot("connect-button").getBoundingClientRect();
    // On the edge itself, as far in as the cut would reach.
    const edge = document.elementFromPoint(right - 1, bottom - height / 2);
    expect(slot("connect-button").contains(edge)).toBe(true);
    if (declaration !== "--radius: 50%") expect(isCut("connect-button")).toBe(false);
  });

  test("leaves the background to any rule of the app", async () => {
    appCss(`button { background-color: rgb(1, 2, 3) }`);
    render(<ConnectButton />, [mockWallet()]);
    await expect.element(connectButton).toBeVisible();
    await settled();
    const { left, top } = slot("connect-button").getBoundingClientRect();
    const pixel = await pixels();
    expect(pixel(left + 6, top + 6)).toEqual([1, 2, 3]);
  });

  test.each([0, 0.25, 0.5, 0.75])(
    "leaves nothing of the button in the cut corner, %f px off the grid",
    async (offset) => {
      onRoot("light");
      appCss(
        `${SHARP} button { background-color: #ff0000; border-color: #ff0000 } body { margin: 0; padding: ${20 + offset}px; background: #ffffff }`,
      );
      render(<ConnectButton />, [mockWallet()]);
      await expect.element(connectButton).toBeVisible();
      await settled();
      const { right, bottom } = slot("connect-button").getBoundingClientRect();
      const pixel = await pixels();
      const corner = [0, 1, 2].flatMap((inset) => [
        pixel(Math.round(right) - 1 - inset, Math.round(bottom) - 1),
        pixel(Math.round(right) - 1, Math.round(bottom) - 1 - inset),
      ]);
      expect(corner).toEqual(corner.map(() => [255, 255, 255]));
    },
  );

  test("keeps the focus ring in one piece", async () => {
    onRoot("light");
    appCss(
      `${SHARP} :root { --cropskit-ring: #ff0000 } body { margin: 20px; background: #ffffff }`,
    );
    render(<ConnectButton />, [mockWallet()]);
    await expect.element(connectButton).toBeVisible();
    await userEvent.keyboard("{Tab}");
    await expect.element(connectButton).toHaveFocus();
    await settled();
    const { left, top, right, bottom } = slot("connect-button").getBoundingClientRect();
    const pixel = await pixels();
    // The ring is from 2 to 4 px outside of the button.
    const ring = [
      ...Array.from({ length: 24 }, (_, i) => [right + 2.5, bottom + 2.5 - i] as const),
      ...Array.from({ length: 24 }, (_, i) => [right + 2.5 - i, bottom + 2.5] as const),
      [left - 3, top - 3] as const,
    ];
    for (const [x, y] of ring) expect(pixel(x, y), `${x}, ${y}`).toEqual([255, 0, 0]);
    // Inside of it, the page shows through where the corner was.
    expect(pixel(right - 2, bottom - 2)).toEqual([255, 255, 255]);
  });
});

/** Reads colors off a picture of the page. */
async function pixels(): Promise<(x: number, y: number) => number[]> {
  const base64 = await page.elementLocator(document.documentElement).screenshot({ save: false });
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
  context?.drawImage(image, 0, 0);
  const scale = image.width / document.documentElement.clientWidth;
  return (x, y) => [...(context?.getImageData(x * scale, y * scale, 1, 1).data ?? [])].slice(0, 3);
}

/** From here on, neither a `<style>` nor a `style` attribute passes. Returns what tried to. */
async function strictPolicy(): Promise<string[]> {
  const violations: string[] = [];
  const report = ({ violatedDirective, sourceFile, sample }: SecurityPolicyViolationEvent): void =>
    void violations.push(`${violatedDirective} ${sourceFile} ${sample}`);
  document.addEventListener("securitypolicyviolation", report);
  // Vite has already injected the stylesheet that an app would link to.
  const styles = document.querySelectorAll("style").length;
  onTestFinished(() => {
    document.removeEventListener("securitypolicyviolation", report);
    expect(document.querySelectorAll("style")).toHaveLength(styles);
  });
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "style-src 'self'";
  document.head.append(policy);

  const probe = document.createElement("div");
  probe.setAttribute("style", "color: red");
  // One for each policy: they stay for as long as the page does.
  await expect.poll(() => violations.length).toBeGreaterThan(0);
  violations.length = 0;
  return violations;
}

describe("a strict Content Security Policy", () => {
  test("needs no exception for the button and what it opens", async () => {
    const violations = await strictPolicy();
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
    expect(hasSlot("network-switcher")).toBe(true);
  });

  test("needs none for the panels", async () => {
    const violations = await strictPolicy();
    render(
      <>
        <ConnectPanel />
        <AccountPanel />
      </>,
      [mockWallet(), phone().connector],
    );
    await row(/Scan QR code/).click();
    await expect.element(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await row("Back").click();
    await row("Mock Wallet").click();
    await row("Receive address").click();
    await expect.element(page.getByRole("img", { name: "QR code of your address" })).toBeVisible();
    await settled();
    expect(violations).toEqual([]);
  });
});

test("things fade but nothing moves for a user who asked for less motion", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  onTestFinished(async () => {
    await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  });
  expect(matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
  const ran = new Set<string>();
  const note = (event: Event): void => {
    if (event instanceof TransitionEvent) ran.add(event.propertyName);
    if (event instanceof AnimationEvent) ran.add(event.animationName);
  };
  for (const type of ["transitionrun", "animationstart"] as const) {
    document.addEventListener(type, note, true);
    onTestFinished(() => document.removeEventListener(type, note, true));
  }
  render(<ConnectButton />, [hungAuthorizedWallet(), lockedWallet(), rejectingWallet()]);
  await connectButton.click();
  await expect.element(dialog).toBeVisible();
  expect(styleOf("connect-modal").transform).toBe("none");
  await row("Locked Wallet").click();
  await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
  // Static, but still there.
  expect(slot("progress").getBoundingClientRect().height).toBe(80);
  await row("Back").click();
  await row("Rejecting Wallet").click();
  await expect.element(dialog).toHaveAccessibleName("Connection declined");
  await row("Close").click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(ran).toContain("opacity");
  expect([...ran].filter((name) => !/^(opacity|(background-)?color)$/.test(name))).toEqual([]);
});

/** What a user would hit at the middle of an element. */
function onTop(name: string): Element | null {
  const { left, top, width } = slot(name).getBoundingClientRect();
  return document.elementFromPoint(left + width / 2, top + 8);
}

test("covers an app's sticky header, without the app having to know", async () => {
  await page.viewport(400, 300);
  appCss(`.bar { position: sticky; top: 0; z-index: 50; height: 200px; background: teal }`);
  render(
    <header className="bar">
      <ConnectButton />
    </header>,
    [mockWallet()],
  );
  await connectButton.click();
  await expect.element(dialog).toBeVisible();
  await settled();
  expect(slot("connect-modal").contains(onTop("connect-modal"))).toBe(true);
  expect(document.elementFromPoint(2, 2)).toBe(slot("backdrop"));
  await row("Mock Wallet").click();
  await row(`${ALICE_SHORT} Ethereum`).click();
  await expect.element(dialog).toHaveAccessibleName("Account");
  await settled();
  expect(slot("account-popover").contains(onTop("account-popover"))).toBe(true);
});

test("takes a stacking order from the app", async () => {
  appCss(`:root { --cropskit-z-index: 7 }`);
  await openPicker();
  expect([styleOf("backdrop").zIndex, styleOf("connect-modal").zIndex]).toEqual(["7", "7"]);
});

test("fades a new screen in once, and the first one only with its dialog", async () => {
  const fades: string[] = [];
  const note = ({ target, propertyName }: TransitionEvent): void => {
    if (propertyName !== "opacity" || !(target instanceof HTMLElement)) return;
    const { slot: name = "" } = target.dataset;
    if (["view", "connect-modal"].includes(name)) fades.push(name);
  };
  document.addEventListener("transitionrun", note, true);
  onTestFinished(() => document.removeEventListener("transitionrun", note, true));
  render(<ConnectButton />, [lockedWallet()]);
  await connectButton.click();
  await expect.element(dialog).toBeVisible();
  await settled();
  expect(fades).toEqual(["connect-modal"]);
  await row("Locked Wallet").click();
  await expect.element(dialog).toHaveAccessibleName("Waiting for approval…");
  await settled();
  expect(fades).toEqual(["connect-modal", "view"]);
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
