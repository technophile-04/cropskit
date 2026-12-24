// @vitest-environment jsdom
import { createSessionHandle, type SessionHandle } from "@cropskit/react/config";
import { act, render } from "@testing-library/react";
import { createContext, StrictMode, useContext, useEffect } from "react";
import { describe, expect, test, vi } from "vite-plus/test";

/** What a vendor's hook returns: not ready at first, then with or without a user. */
type Vendor = { ready: boolean; user?: string };
const LOADING: Vendor = { ready: false };

const VendorContext = createContext(LOADING);
function Bridge({ handle }: { handle: SessionHandle<Vendor> }) {
  const vendor = useContext(VendorContext);
  useEffect(() => handle.set(vendor), [handle, vendor]);
  return null;
}
const app = (handle: SessionHandle<Vendor>, vendor: Vendor) => (
  <StrictMode>
    <VendorContext value={vendor}>
      <Bridge handle={handle} />
    </VendorContext>
  </StrictMode>
);

const isPending = async (promise: Promise<unknown>) => {
  const pending = Symbol("pending");
  return (await Promise.race([promise, Promise.resolve(pending)])) === pending;
};

describe("createSessionHandle", () => {
  test("hands what a hook returns to code that asked before React rendered", async () => {
    const handle = createSessionHandle<Vendor>();
    const first = handle.until(() => true);
    const signedIn = handle.until(({ user }) => user !== undefined);

    const { rerender } = render(app(handle, LOADING));
    await expect(first).resolves.toBe(LOADING);
    expect(await isPending(signedIn)).toBe(true);

    rerender(app(handle, { ready: true, user: "alice" }));
    await expect(signedIn).resolves.toEqual({ ready: true, user: "alice" });
  });

  test("answers at once when the value is already there", async () => {
    const handle = createSessionHandle<Vendor>();
    handle.set({ ready: true });
    await expect(handle.until(() => true)).resolves.toEqual({ ready: true });
    await expect(handle.until(({ ready }) => ready)).resolves.toEqual({ ready: true });
  });

  test("counts any value as set, even undefined", async () => {
    const handle = createSessionHandle<string | undefined>();
    handle.set(undefined);
    await expect(handle.until(() => true)).resolves.toBeUndefined();
  });

  test("narrows to what the condition proves", async () => {
    const handle = createSessionHandle<Vendor>();
    handle.set({ ready: true, user: "alice" });
    const { user } = await handle.until(
      (vendor): vendor is Vendor & { user: string } => vendor.user !== undefined,
    );
    expect(user.toUpperCase()).toBe("ALICE");
  });

  test("tells subscribers about each new value, once, until they leave", () => {
    const handle = createSessionHandle<Vendor>();
    const listener = vi.fn();
    const stop = handle.subscribe(listener);
    const value = { ready: true };
    const { rerender } = render(app(handle, value));
    rerender(app(handle, value));
    expect(listener.mock.calls).toEqual([[value]]);

    stop();
    act(() => handle.set({ ready: false }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("a listener may leave while a value is being delivered", () => {
    const handle = createSessionHandle<number>();
    const seen: string[] = [];
    const stop = handle.subscribe(() => {
      seen.push("first");
      stop();
    });
    handle.subscribe(() => void seen.push("second"));
    handle.set(1);
    handle.set(2);
    expect(seen).toEqual(["first", "second", "second"]);
  });

  test("stops waiting when told to, for a login the user closed", async () => {
    const handle = createSessionHandle<Vendor>();
    const closed = new AbortController();
    const signedIn = handle.until(({ user }) => user !== undefined, { signal: closed.signal });
    closed.abort();
    await expect(signedIn).rejects.toMatchObject({ name: "AbortError" });
    await expect(handle.until(() => true, { signal: closed.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  test("a condition that throws fails the wait, and nobody else's", async () => {
    const handle = createSessionHandle<Vendor>();
    const broken = handle.until(() => {
      throw new Error("Broken condition.");
    });
    const sound = handle.until(() => true);
    handle.set(LOADING);
    await expect(broken).rejects.toThrow("Broken condition.");
    await expect(sound).resolves.toBe(LOADING);
  });
});
