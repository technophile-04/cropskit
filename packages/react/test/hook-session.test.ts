import { createHookSession, type HookState } from "@cropskit/react/session";
import { mockWallet } from "@cropskit/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

type Wallet = { address: string; label?: string };
const ALICE: Wallet = { address: "alice" };
const BOB: Wallet = { address: "bob" };

/** `sessionStorage`, which survives a redirect to a login page and back. */
function stubStorage(): void {
  const items = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    },
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  stubStorage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A vendor's React SDK. Each `load` is a page load, with `render` as what its hooks return. */
function vendor() {
  const login = vi.fn<HookState<Wallet>["login"]>();
  const logout = vi.fn<HookState<Wallet>["logout"]>();
  const load = () => {
    const toProvider = vi.fn((wallet: () => Wallet) =>
      Object.assign(mockWallet().provider, { label: () => wallet().label }),
    );
    const session = createHookSession<Wallet>({
      id: "vendor",
      keyOf: ({ address }) => address,
      toProvider,
    });
    const changes: unknown[] = [];
    const stop = session.subscribe((provider) => void changes.push(provider));
    const render = (wallet: Wallet | null | undefined) => session.set({ wallet, login, logout });
    return { session, changes, stop, render, toProvider };
  };
  return { login, logout, load };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const reasonOf = (work: Promise<unknown>) =>
  work.then(
    () => "resolved",
    (error: unknown) => error,
  );

describe("restore", () => {
  test("waits for the vendor to load, then returns the user's wallet or null", async () => {
    const { session, render } = vendor().load();
    const restored = session.restore();
    render(undefined);
    render(null);
    expect(await restored).toBeNull();
    render(ALICE);
    expect(await session.restore()).toMatchObject({ request: expect.any(Function) });
  });

  test("gives one provider per wallet, which always sees what the hook returned last", async () => {
    const { session, render, toProvider } = vendor().load();
    render({ ...ALICE, label: "old" });
    const provider = await session.restore();
    render({ ...ALICE, label: "new" });
    expect(await session.restore()).toBe(provider);
    expect(provider).toHaveProperty("label", expect.any(Function));
    expect(toProvider.mock.results[0]?.value.label()).toBe("new");
    render(BOB);
    expect(await session.restore()).not.toBe(provider);
  });

  test("tries again after the vendor failed to give a provider", async () => {
    const { session, render, toProvider } = vendor().load();
    toProvider.mockImplementationOnce(() => {
      throw new Error("Not yet.");
    });
    render(ALICE);
    await expect(session.restore()).rejects.toThrow("Not yet.");
    expect(await session.restore()).toBeTruthy();
  });
});

describe("login", () => {
  test("opens the vendor's window and resolves once there is a wallet", async () => {
    const { login, load } = vendor();
    const { session, render } = load();
    render(null);
    const connected = session.login();
    await settle();
    expect(login).toHaveBeenCalledOnce();
    render(null);
    render(ALICE);
    expect(await connected).toBeTruthy();
  });

  test("does not open it for a user who is logged in", async () => {
    const { login, load } = vendor();
    const { session, render } = load();
    render(ALICE);
    await session.login();
    expect(login).not.toHaveBeenCalled();
  });

  test.each([
    ["the user closed the window", undefined, { name: "AbortError" }],
    ["the vendor gave a reason", new Error("No wallet."), { message: "No wallet." }],
  ])("ends when %s, and can be tried again", async (_, reason, expected) => {
    const { session, render } = vendor().load();
    render(null);
    const refused = reasonOf(session.login());
    await settle();
    session.refuse(reason);
    expect(await refused).toMatchObject(expected);

    const connected = session.login();
    await settle();
    render(ALICE);
    expect(await connected).toBeTruthy();
  });

  test("ends when the vendor's login call itself fails", async () => {
    const { login, load } = vendor();
    const { session, render } = load();
    render(null);
    login.mockRejectedValueOnce(new Error("Popup blocked."));
    expect(await reasonOf(session.login())).toMatchObject({ message: "Popup blocked." });
    login.mockImplementationOnce(() => {
      throw new Error("Not configured.");
    });
    expect(await reasonOf(session.login())).toMatchObject({ message: "Not configured." });
  });

  test("gives up on the previous one when it starts again", async () => {
    const { session, render } = vendor().load();
    render(null);
    const first = reasonOf(session.login());
    await settle();
    const second = session.login();
    expect(await first).toMatchObject({ name: "AbortError" });
    await settle();
    render(ALICE);
    expect(await second).toBeTruthy();
  });

  test("says what is missing when the vendor never loads", async () => {
    const { login, load } = vendor();
    const { session } = load();
    const reason = reasonOf(session.login());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await reason).toMatchObject({
      name: "TimeoutError",
      message: expect.stringContaining("Provider"),
    });
    expect(login).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  test("resolves once the vendor agrees that the user is out", async () => {
    const { logout, load } = vendor();
    const { session, render } = load();
    render(ALICE);
    const done = vi.fn();
    void session.logout().then(done);
    await settle();
    expect(logout).toHaveBeenCalledOnce();
    expect(done).not.toHaveBeenCalled();
    render(null);
    await settle();
    expect(done).toHaveBeenCalled();
  });

  test("leaves the vendor alone when nobody is logged in", async () => {
    const { logout, load } = vendor();
    const { session, render } = load();
    render(null);
    await session.logout();
    expect(logout).not.toHaveBeenCalled();
  });

  test("ends a login under way", async () => {
    const { session, render } = vendor().load();
    render(null);
    const login = reasonOf(session.login());
    await settle();
    await session.logout();
    expect(await login).toMatchObject({ name: "AbortError" });
  });

  test("fails rather than waiting forever for a vendor that ignores it", async () => {
    const { session, render } = vendor().load();
    render(ALICE);
    const reason = reasonOf(session.logout());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await reason).toMatchObject({ name: "TimeoutError" });
  });
});

describe("subscribe", () => {
  test("reports logins, account switches and logouts, but nothing twice", async () => {
    const { changes, render } = vendor().load();
    render(undefined);
    render(null);
    render(null);
    await settle();
    expect(changes).toEqual([]);

    render(ALICE);
    await settle();
    render({ ...ALICE });
    render(undefined);
    render(ALICE);
    await settle();
    expect(changes).toHaveLength(1);

    render(BOB);
    await settle();
    render(null);
    await settle();
    expect(changes).toHaveLength(3);
    expect(changes[1]).not.toBe(changes[0]);
    expect(changes[2]).toBeNull();
  });

  test("does not report the session that the page started with", async () => {
    const { changes, render } = vendor().load();
    render(ALICE);
    await settle();
    expect(changes).toEqual([]);
    render(null);
    expect(changes).toEqual([null]);
  });

  test("reports it when it is how a login that left the page came back", async () => {
    const product = vendor();
    const before = product.load();
    before.render(null);
    void reasonOf(before.session.login());
    await settle();

    const after = product.load();
    after.render(ALICE);
    await settle();
    expect(after.changes).toHaveLength(1);

    const reloaded = product.load();
    reloaded.render(ALICE);
    await settle();
    expect(reloaded.changes).toEqual([]);
  });

  test("a login that ended on the page does not count as one that left it", async () => {
    const product = vendor();
    const { session, render } = product.load();
    render(null);
    const login = reasonOf(session.login());
    await settle();
    session.refuse();
    await login;

    const reloaded = product.load();
    reloaded.render(ALICE);
    await settle();
    expect(reloaded.changes).toEqual([]);
  });

  test("a logout while the new wallet is still being opened wins", async () => {
    const { changes, render } = vendor().load();
    render(null);
    render(ALICE);
    render(null);
    await settle();
    expect(changes).toEqual([null]);
  });

  test("stops when told to", async () => {
    const { changes, render, stop } = vendor().load();
    render(null);
    stop();
    render(ALICE);
    await settle();
    expect(changes).toEqual([]);
  });
});

test("works where storage is off limits", async () => {
  vi.stubGlobal("window", {
    get sessionStorage() {
      throw new DOMException("Denied.", "SecurityError");
    },
  });
  const { session, render } = vendor().load();
  render(null);
  const connected = session.login();
  await settle();
  render(ALICE);
  expect(await connected).toBeTruthy();
});
