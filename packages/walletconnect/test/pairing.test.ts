import { getConnection } from "@wagmi/core";
import { walletConnectTransport, walletConnectWallet } from "@cropskit/walletconnect";
import { base } from "viem/chains";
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
    await expect.poll(() => page.uris.length).toBe(1);
    await page.connector.disconnect();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");

    await expect.poll(() => phone.sessions()).toBe(0);
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("ends a session that the wallet has just approved", async () => {
    const { page, phone } = open();
    const attempt = codeOf(page.login());
    await expect.poll(() => phone.prompts, { interval: 1 }).toBe(1);
    await page.connector.disconnect();
    await expect(attempt).resolves.toBe("E_PAIRING_CANCELLED");
    await expect.poll(() => phone.sessions()).toBe(0);
  });

  test("gives the next attempt a code of its own", async () => {
    const { page, phone } = open(createPhone("ignore"));
    const first = codeOf(page.connector.connect());
    await expect.poll(() => page.uris.length).toBe(1);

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
    const { page } = open();
    sdkInit.mockReturnValue(new Promise(() => {}));
    const attempt = codeOf(page.login());
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(attempt).resolves.toBe("E_STORAGE_UNAVAILABLE");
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
  const transport = walletConnectTransport({ projectId: unique("project"), chains: [base] });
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
  // It was given no way to reach a node, and must not pick one for the app.
  await expect(provider.request({ method: "eth_blockNumber" })).rejects.toMatchObject({
    code: 4200,
    message: expect.stringContaining("transports"),
  });
  await transport.disconnect?.();
  await expect.poll(() => phone.sessions()).toBe(0);
});
