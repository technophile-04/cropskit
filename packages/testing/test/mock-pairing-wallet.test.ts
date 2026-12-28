import {
  type Connector,
  type CreateConnectorFn,
  connect,
  createConfig,
  createStorage,
  getConnection,
  getConnectorClient,
} from "@wagmi/core";
import { disconnectWallet, normalizeError, restoreSession } from "@cropskit/core";
import { mockChain, mockPairingWallet, type MockPairingWalletOptions } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import type { EIP1193Provider } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

/** An app with one phone. Each `load` is a page load that shares storage with the last. */
function setup(options?: MockPairingWalletOptions) {
  const phone = mockPairingWallet(options);
  const items = new Map<string, string>();
  const load = () => {
    const config = createConfig({
      chains: [mainnet],
      connectors: [phone],
      transports: { [mainnet.id]: mockChain() },
      storage: createStorage({
        storage: {
          getItem: (key) => items.get(key),
          setItem: (key, value) => void items.set(key, value),
          removeItem: (key) => void items.delete(key),
        },
      }),
    });
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    const uris: unknown[] = [];
    connector.emitter.on("message", ({ type, data }) => {
      if (type === "display_uri") uris.push(data);
    });
    /** Settles with what the user sees at the end of a try. */
    const login = (): Promise<string> =>
      connect(config, { connector }).then(
        ({ accounts }) => accounts.join(),
        (error: unknown) => normalizeError(error).code,
      );
    return { config, connector, uris, login };
  };
  return { phone, load, ...load() };
}

describe("a pairing", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_800_000_000_000 }));
  afterEach(() => void vi.useRealTimers());

  test("shows a code like WalletConnect's, then connects once the phone approves", async () => {
    const { phone, config, uris, login } = setup({ accounts: [BOB], chainId: 1 });
    expect(phone.uri()).toBe("");
    expect(phone.count()).toBe(0);

    const outcome = login();
    await vi.advanceTimersByTimeAsync(49);
    expect(uris).toEqual([]);
    expect(phone.uri()).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(uris).toEqual([phone.uri()]);
    // Five minutes from now.
    expect(phone.uri()).toMatch(
      /^wc:[0-9a-f]{64}@2\?expiryTimestamp=1800000300&relay-protocol=irn&symKey=[0-9a-f]{64}$/,
    );
    expect([phone.count(), phone.active()]).toEqual([1, 1]);

    phone.approve();
    await expect(outcome).resolves.toBe(BOB);
    expect(getConnection(config)).toMatchObject({ status: "connected", chainId: 1 });
    expect([phone.count(), phone.active()]).toEqual([1, 0]);
  });

  test("shows its code at once if it has no delay", async () => {
    const { phone, uris, login } = setup({ uriDelayMs: 0 });
    void login();
    expect(uris).toEqual([phone.uri()]);
  });

  test("shows no code after it is called off, and ignores a late answer", async () => {
    const { phone, config, connector, uris, login } = setup();
    const outcome = login();
    await vi.advanceTimersByTimeAsync(20);
    await connector.disconnect();
    await expect(outcome).resolves.toBe("E_PAIRING_CANCELLED");
    phone.approve();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(uris).toEqual([]);
    expect(phone.uri()).toBe("");
    expect([phone.count(), phone.active()]).toEqual([1, 0]);
    expect(config.state.status).toBe("disconnected");
    await expect(connector.isAuthorized()).resolves.toBe(false);
  });

  test("shows no code for a pairing that is already answered", async () => {
    const { phone, uris, login } = setup();
    const outcome = login();
    phone.approve();
    await expect(outcome).resolves.toMatch(/^0x/);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(uris).toEqual([]);
  });

  test("ends with the error that the test picks, and the next one gets a new code", async () => {
    const { phone, uris, login } = setup({ uriDelayMs: 0 });
    const declined = login();
    phone.fail(Object.assign(new Error("User rejected."), { code: 4001 }));
    await expect(declined).resolves.toBe("E_USER_REJECTED");

    const approved = login();
    phone.approve();
    await expect(approved).resolves.toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
    expect(new Set(uris).size).toBe(2);
    expect(phone.count()).toBe(2);
  });

  test("answers only the latest of two", async () => {
    const { phone, login } = setup({ uriDelayMs: 0 });
    const [replaced, latest] = [login(), login()];
    await expect(replaced).resolves.toBe("E_PAIRING_CANCELLED");
    expect([phone.count(), phone.active()]).toEqual([2, 1]);
    phone.approve();
    await expect(latest).resolves.toMatch(/^0x/);
  });

  test.each([
    // From 0.7 seconds past a whole one, so rounded up to the next.
    { codeLastsMs: 1_500, lastsMs: 2_300 },
    { codeLastsMs: 100, lastsMs: 300 },
    { codeLastsMs: 300, lastsMs: 300 },
  ])("lasts $lastsMs ms with codeLastsMs $codeLastsMs, as its code says", async (each) => {
    vi.setSystemTime(1_800_000_000_700);
    const { phone, login } = setup({ codeLastsMs: each.codeLastsMs, uriDelayMs: 0 });
    const outcome = login();
    expect(phone.uri()).toContain(`expiryTimestamp=${(1_800_000_000_700 + each.lastsMs) / 1_000}&`);
    await vi.advanceTimersByTimeAsync(each.lastsMs - 1);
    expect(phone.active()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(outcome).resolves.toBe("E_PAIRING_EXPIRED");
    expect(phone.active()).toBe(0);
  });

  test("cannot be approved after its code expired, even if timers run late", async () => {
    const { phone, login } = setup({ codeLastsMs: 1_000, uriDelayMs: 0 });
    const outcome = login();
    vi.setSystemTime(1_800_000_001_000);
    phone.approve();
    await expect(outcome).resolves.toBe("E_PAIRING_EXPIRED");
  });

  // The second is longer than a timer can wait.
  test.each([Infinity, 2 ** 40])("is still open after a day with codeLastsMs %d", async (lasts) => {
    const { phone, login } = setup({ codeLastsMs: lasts, uriDelayMs: 0 });
    const outcome = login();
    if (lasts === Infinity) expect(phone.uri()).not.toContain("expiryTimestamp");
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000);
    expect(phone.active()).toBe(1);
    phone.approve();
    await expect(outcome).resolves.toMatch(/^0x/);
  });

  test("shows a code that no phone opens, if the test gives it another scheme", async () => {
    const { phone, login } = setup({ scheme: "example", uriDelayMs: 0 });
    void login();
    expect(phone.uri()).toMatch(/^example:[0-9a-f]{64}@2\?/);
  });
});

test("a session survives a reload, and ends with a disconnect until the next scan", async () => {
  const { phone, load, login } = setup({
    id: "phone",
    name: "My phone",
    icon: "data:,",
    uriDelayMs: 0,
  });
  const paired = login();
  phone.approve();
  await paired;

  const page = load();
  expect(page.connector).toMatchObject({ id: "phone", name: "My phone", icon: "data:," });
  await restoreSession(page.config);
  expect(page.config.state.status).toBe("connected");
  expect(phone.count()).toBe(1);

  const session = await getConnectorClient(page.config);
  await expect(session.request({ method: "eth_accounts" })).resolves.toHaveLength(1);
  await disconnectWallet(page.config);
  // The phone forgot the app too, not just the app the phone.
  await expect(session.request({ method: "eth_accounts" })).resolves.toEqual([]);
  await expect(page.connector.isAuthorized()).resolves.toBe(false);
  const again = page.login();
  expect(page.config.state.status).not.toBe("connected");
  phone.approve();
  await again;
  expect(page.config.state.status).toBe("connected");
  expect(phone.count()).toBe(2);
});

/** A phone that has forgotten the app, and what the phone shares with it from then on. */
async function forgotten() {
  const app = setup({ uriDelayMs: 0 });
  const first = app.login();
  app.phone.approve();
  await first;
  const session = await getConnectorClient(app.config);
  await disconnectWallet(app.config);
  return { ...app, shared: () => session.request({ method: "eth_accounts" }) };
}

async function wait(steps: number): Promise<void> {
  // One after another is the point.
  // oxlint-disable-next-line no-await-in-loop
  for (let i = 0; i < steps; i += 1) await Promise.resolve();
}

describe("an approval that crosses a cancellation", () => {
  /** However far the approval got by the time of the cancellation. */
  const steps = Array.from({ length: 12 }, (_, step) => step);

  test.each(steps)("leaves no session on the phone, %d steps in", async (step) => {
    const { phone, connector, login, shared } = await forgotten();
    const outcome = login();
    phone.approve();
    await wait(step);
    await connector.disconnect();
    await outcome;
    await expect.poll(shared).toEqual([]);
  });

  test.each(steps)("does not end the pairing that replaced it, %d steps in", async (step) => {
    const { phone, config, login, shared } = await forgotten();
    const replaced = login();
    phone.approve();
    await wait(step);
    const latest = login();
    phone.approve();
    await Promise.all([replaced, latest]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await expect(shared()).resolves.toHaveLength(1);
    expect(config.state.status).toBe("connected");
  });
});

runAdapterConformanceSuite("mockPairingWallet", (scenario) => {
  const phone = mockPairingWallet();
  let provider: (() => Promise<unknown>) | undefined;
  const connector: CreateConnectorFn = (config) => {
    // The user has the phone at hand, and answers each code as soon as it shows.
    config.emitter.on("message", ({ type }) => {
      if (type !== "display_uri") return;
      if (scenario === "cancels")
        phone.fail(Object.assign(new Error("User rejected."), { code: 4001 }));
      else phone.approve();
    });
    const created = phone(config);
    provider = () => created.getProvider();
    return scenario === "never-restores"
      ? Object.assign(created, { isAuthorized: () => new Promise<never>(() => {}) })
      : created;
  };
  return {
    connector,
    promptCount: () => phone.count(),
    async endSession() {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` leaves the provider of a connector untyped.
      const session = (await provider?.()) as EIP1193Provider;
      await session.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      });
    },
  };
});
