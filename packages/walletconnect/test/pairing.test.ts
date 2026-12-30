import { getConnection } from "@wagmi/core";
import { warmUp } from "@cropskit/core/pairing";
import { walletConnectTransport, walletConnectWallet } from "@cropskit/walletconnect";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { codeOf, createBrowser, createPhone, relay, sdkInit, unique } from "./browser.ts";

afterEach(() => {
  relay.set({ status: "up" });
  vi.useRealTimers();
});

function open(phone = createPhone()) {
  const browser = createBrowser(phone);
  browser.use();
  const page = browser.load(walletConnectWallet({ projectId: unique("project") }));
  return { browser, phone, page };
}

describe("calling a pairing off", () => {
  test("turns down a wallet that approves too late", async () => {
    const { page, phone } = open();
    const first = codeOf(page.login());
    await expect.poll(() => page.uris.length, { timeout: 5_000 }).toBe(1);
    await page.connector.disconnect();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");

    await expect.poll(() => phone.sessions()).toBe(0);
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("ends a session that the wallet has just approved", async () => {
    const { page, phone } = open();
    const attempt = codeOf(page.login());
    await expect.poll(() => phone.prompts, { interval: 1, timeout: 5_000 }).toBe(1);
    await page.connector.disconnect();
    await expect(attempt).resolves.toBe("E_PAIRING_CANCELLED");
    await expect.poll(() => phone.sessions()).toBe(0);
  });

  test("gives the next attempt a code of its own", async () => {
    const { page, phone } = open(createPhone("ignore"));
    const first = codeOf(page.connector.connect());
    await expect.poll(() => page.uris.length, { timeout: 5_000 }).toBe(1);

    phone.answer = "approve";
    await page.login();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    expect(new Set(page.uris).size).toBe(2);
    expect(getConnection(page.config).status).toBe("connected");
  });

  test("never shows the code of an attempt that was called off", async () => {
    const { page } = open();
    const first = codeOf(page.connector.connect());
    const second = page.login();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    await second;
    expect(page.uris).toHaveLength(1);
  });
});

describe("an attempt that another one replaced", () => {
  test("cannot end the new session when its wallet approves after all", async () => {
    const { page, phone } = open();
    let approve: (() => void) | undefined;
    phone.thinking = new Promise((resolve) => {
      approve = resolve;
    });
    const first = codeOf(page.connector.connect());
    await expect.poll(() => phone.prompts, { timeout: 5_000 }).toBe(1);

    phone.thinking = undefined;
    await page.login();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    approve?.();

    await expect.poll(() => phone.approvals()).toBe(2);
    // The late session goes, and nothing that follows takes the new one along.
    await expect.poll(() => phone.sessions()).toBeLessThan(2);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(phone.sessions()).resolves.toBe(1);
    expect(getConnection(page.config).status).toBe("connected");
    const provider = await page.connector.getProvider();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi types every provider as `unknown`.
    const wallet = provider as { request(args: { method: string }): Promise<unknown> };
    await expect(wallet.request({ method: "personal_sign" })).resolves.toBe("0xsigned");
  });

  test("ends only its own session when it is called off just as the wallet approves", async () => {
    const { browser, phone } = open();
    const transport = walletConnectTransport({ projectId: unique("project"), chains: [base] });
    const onUri = (uri: string): void => void phone.scan(uri);
    const provider = await transport.connect({ onUri, signal: new AbortController().signal });
    const kept = phone.topic();

    const attempt = new AbortController();
    const [sdk] = await Promise.all(browser.sdks);
    // The approval is in, and what waits for it has yet to run.
    sdk?.client.events.once("session_connect", () => queueMicrotask(() => attempt.abort()));
    await expect(transport.connect({ onUri, signal: attempt.signal })).rejects.toThrow("aborted");

    await expect.poll(() => phone.sessions()).toBe(1);
    expect(sdk?.client.session.getAll().map(({ topic }) => topic)).toEqual([kept]);
    await expect(provider.request({ method: "eth_chainId" })).resolves.toBe("0x2105");
  });

  test("does not take the place of the new session while its own is still opening", async () => {
    const { browser, page, phone } = open();
    const getItem = browser.storage.getItem.bind(browser.storage);
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let opening = 0;
    browser.storage.getItem = async (key) => {
      if (key === "cropskit.chain" && (opening += 1) === 1) await held;
      return getItem(key);
    };
    warmUp(page.connector);
    await expect.poll(() => browser.sdks.length).toBe(1);
    const [sdk] = await Promise.all(browser.sdks);
    const listeners = () => sdk?.client.events.listenerCount("session_event");
    const before = listeners();

    const first = codeOf(page.connector.connect());
    await expect.poll(() => opening, { timeout: 5_000 }).toBe(1);
    await page.login();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    release?.();
    await expect.poll(() => phone.sessions()).toBe(1);

    await page.connector.disconnect();
    // Every session that was opened has stopped listening, so none was forgotten.
    expect(listeners()).toBe(before);
  });
});

describe("the relay", () => {
  test.each([
    ["Unauthorized: origin not allowed", "E_PAIRING_DOMAIN_NOT_ALLOWED"],
    ["Project not found", "E_PAIRING_PROJECT_INVALID"],
    ["Unauthorized: invalid key", "E_PAIRING_PROJECT_INVALID"],
  ])("explains what to do about %j, then lets the user try again", async (reason, code) => {
    const { page } = open();
    relay.set({ status: "refuses", reason });
    await expect(codeOf(page.login())).resolves.toBe(code);

    relay.set({ status: "up" });
    await page.login();
    expect(getConnection(page.config).status).toBe("connected");
  });

  test("is given up on when it cannot be reached", async () => {
    vi.useFakeTimers();
    const { page } = open();
    relay.set({ status: "down" });
    const attempt = codeOf(page.login());
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(attempt).resolves.toBe("E_PAIRING_RELAY_UNREACHABLE");
  });

  test("lets a code expire after five minutes", async () => {
    vi.useFakeTimers();
    const { page } = open(createPhone("ignore"));
    const attempt = codeOf(page.login());
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    await expect(attempt).resolves.toBe("E_PAIRING_EXPIRED");
  });
});

describe("the browser's storage", () => {
  test("is reported when it is full", async () => {
    const { browser, page } = open();
    const setItem = browser.storage.setItem.bind(browser.storage);
    browser.storage.setItem = async (key, value) => {
      // The SDK never waits for its event log, which is off anyway.
      if (key.includes("event")) return setItem(key, value);
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    };
    await expect(codeOf(page.login())).resolves.toBe("E_STORAGE_UNAVAILABLE");
  });

  test("is reported when it never opens", async () => {
    vi.useFakeTimers();
    const { browser, page } = open();
    sdkInit.mockReturnValue(new Promise(() => {}));
    const attempt = codeOf(page.login());
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(attempt).resolves.toBe("E_STORAGE_UNAVAILABLE");
    vi.useRealTimers();

    // A start that hangs must not be what the next try waits for.
    browser.use();
    await page.login();
    expect(getConnection(page.config).status).toBe("connected");
  });
});

describe("warming up", () => {
  test("starts the SDK without a code, a session or the relay", async () => {
    sdkInit.mockClear();
    const { browser, page } = open();
    const connections = relay.connections();
    warmUp(page.connector);
    await expect.poll(() => browser.sdks.length).toBe(1);
    await browser.sdks[0];
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(relay.connections()).toBe(connections);
    expect(page.uris).toEqual([]);

    await page.login();
    expect(browser.sdks).toHaveLength(1);
    expect(getConnection(page.config).status).toBe("connected");
  });

  test("keeps quiet when the SDK cannot start, and leaves the login to say so", async () => {
    const { page } = open();
    sdkInit.mockRejectedValueOnce(new Error("IndexedDB is blocked."));
    warmUp(page.connector);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await page.login();
    expect(getConnection(page.config).status).toBe("connected");
  });
});

test("turns down a wallet that shares no account", async () => {
  const phone = createPhone();
  phone.accountsOn = () => [];
  const { page } = open(phone);
  await expect(codeOf(page.login())).resolves.toBe("E_UNSUPPORTED_CHAIN");
});

test("works as a Pairing Transport without wagmi", async () => {
  const { browser, phone } = open();
  browser.use();
  const transport = walletConnectTransport({
    projectId: unique("project"),
    chains: [base, mainnet],
    transports: { [mainnet.id]: http() },
  });
  expect(transport.id).toBe("walletConnect");
  const attempt = new AbortController();
  const provider = await transport.connect({
    onUri: (uri) => void phone.scan(uri),
    signal: attempt.signal,
  });
  // Too late to call anything off.
  attempt.abort();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await expect(phone.sessions()).resolves.toBe(1);
  await expect(provider.request({ method: "eth_chainId" })).resolves.toBe("0x2105");
  // It was given no way to reach this chain, and must not pick one for the app.
  await expect(provider.request({ method: "eth_blockNumber" })).rejects.toMatchObject({
    code: 4200,
    message: expect.stringMatching(/chain 8453.*`transports`/),
  });
  await transport.disconnect?.();
  await expect.poll(() => phone.sessions()).toBe(0);
});
