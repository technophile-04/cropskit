import type { SiweAdapter } from "@cropskit/core/siwe";
import { useSiwe } from "@cropskit/react/siwe";
import { mockWallet } from "@cropskit/testing";
import { ConnectButton } from "@cropskit/ui";
import { SiweVerifyStep } from "@cropskit/ui/siwe";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  connectButton,
  dialog,
  expectAccessible,
  expectTouchable,
  hasSlot,
  render,
  settled,
  slot,
} from "./app.tsx";

beforeEach(() => page.viewport(1024, 768));

const button = (name: string) => page.getByRole("button", { name, exact: true });
const step = () => slot("siwe-modal").dataset;

/** A page with a wallet and a server that believes everything. */
function setup(sign: () => unknown = () => "0x12") {
  const personalSign = vi.fn(sign);
  const adapter = {
    getNonce: async () => "abcdef1234567890",
    verify: vi.fn<SiweAdapter["verify"]>(async () => true),
    signOut: async () => undefined,
  };
  function SignInLater() {
    const { session, signIn } = useSiwe(adapter);
    return (
      <button type="button" onClick={() => signIn()}>
        Sign in later: {session.status}
      </button>
    );
  }
  render(
    <>
      <ConnectButton />
      <SignInLater />
      <SiweVerifyStep adapter={adapter} statement="Welcome." />
    </>,
    [mockWallet({ name: "Wallet One", answers: { personal_sign: personalSign } })],
  );
  return { adapter, personalSign };
}

async function connect(): Promise<void> {
  await connectButton.click();
  await button("Wallet One").click();
  await expect.element(page.getByRole("heading", { name: "Verify your account" })).toBeVisible();
}

test("follows the connection, keeps the focus, and closes once the user signed in", async () => {
  const user = new EventTarget();
  const { adapter } = setup(
    () => new Promise((resolve) => user.addEventListener("approve", () => resolve("0x12"))),
  );
  await connect();
  await expect.poll(() => hasSlot("connect-modal")).toBe(false);
  await settled();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(slot("siwe-modal").contains(document.activeElement)).toBe(true);
  expect(step()).toMatchObject({ state: "idle", view: "signed-out" });
  await expectAccessible();

  await button("Sign in").click();
  await expect.element(dialog).toHaveAccessibleName("Waiting for signature…");
  await expect.element(page.getByText("Confirm the sign-in in Wallet One.")).toBeVisible();
  expect(slot("siwe-modal").contains(document.activeElement)).toBe(true);
  await expectAccessible();

  user.dispatchEvent(new Event("approve"));
  await expect.poll(() => hasSlot("siwe-modal")).toBe(false);
  expect(adapter.verify.mock.calls[0]?.[0].message).toContain("Welcome.");
  expect(slot("connect-button").dataset["state"]).toBe("connected");
  await expect.poll(() => document.activeElement).toBe(slot("connect-button"));
});

test("explains what went wrong, and lets the user try again", async () => {
  const { adapter, personalSign } = setup();
  personalSign.mockImplementationOnce(() => {
    throw Object.assign(new Error("No."), { code: 4001 });
  });
  await connect();
  await button("Sign in").click();
  await expect.element(dialog).toHaveAccessibleName("Sign-in declined");
  expect(step()).toMatchObject({ state: "failed", errorCode: "E_USER_REJECTED" });
  await expectAccessible();

  adapter.verify.mockResolvedValueOnce(false);
  await button("Try again").click();
  await expect.element(dialog).toHaveAccessibleName("Couldn’t sign in");
  await expectAccessible();
  await button("Try again").click();
  await expect.poll(() => hasSlot("siwe-modal")).toBe(false);
});

test("stays away once closed, until the app asks again", async () => {
  const { personalSign } = setup(() => new Promise(() => {}));
  await connect();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => hasSlot("siwe-modal")).toBe(false);
  expect(slot("connect-button").dataset["state"]).toBe("connected");

  await page.getByRole("button", { name: "Sign in later: signed-out" }).click();
  await expect.element(dialog).toHaveAccessibleName("Waiting for signature…");
  expect(personalSign).toHaveBeenCalledTimes(1);
  await button("Close").click();
  await expect.poll(() => hasSlot("siwe-modal")).toBe(false);
  await expect.element(page.getByText("Sign in later: signed-out")).toBeVisible();
});

test("fits a small phone", async () => {
  await page.viewport(320, 640);
  setup();
  await connect();
  await expect.poll(() => hasSlot("connect-modal")).toBe(false);
  await expectTouchable();
  await expectAccessible();
});
