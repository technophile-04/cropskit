import { getConnection, getWalletClient, switchChain } from "@wagmi/core";
import { restoreSession } from "@cropskit/core";
import { getWalletMeta } from "@cropskit/core/config";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { describe, expect, test } from "vite-plus/test";
import { ALICE, BOB, codeOf, createBrowser, createPhone, unique } from "./browser.ts";

/** A browser and a phone that are already connected. `reload` loads the page again. */
async function connected(
  phone = createPhone(),
  answer: () => unknown = () => "0x10",
  via: "transports" | "client" = "transports",
) {
  const browser = createBrowser(phone);
  browser.use();
  const rpc: string[] = [];
  const load = () =>
    browser.load(
      walletConnectWallet({ projectId: unique("project") }),
      (method) => {
        rpc.push(method);
        return answer();
      },
      via,
    );
  const reload = async () => {
    const page = load();
    await restoreSession(page.config);
    return page;
  };
  const page = await reload();
  await page.login();
  const send = async (method: string, params: unknown[] = []): Promise<unknown> => {
    const client = await getWalletClient(page.config);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the tests send what an app could, typed or not.
    return client.request({ method, params } as never, { retryCount: 0 });
  };
  return { browser, phone, page, reload, rpc, send };
}

test("is a mobile wallet called WalletConnect", async () => {
  const { page } = await connected();
  expect(page.connector).toMatchObject({ id: "walletConnect", name: "WalletConnect" });
  expect(getWalletMeta(page.connector)).toMatchObject({ group: "mobile", presents: "inline" });
  expect(page.uris).toEqual([expect.stringMatching(/^wc:[0-9a-f]{64}@2\?/)]);
});

test("asks the wallet to sign, and the app's own node for everything else", async () => {
  const { phone, rpc, send } = await connected();
  await expect(send("personal_sign", ["0x68", ALICE])).resolves.toBe("0xsigned");
  await expect(send("eth_blockNumber")).resolves.toBe("0x10");
  expect(phone.requests).toEqual([
    { method: "personal_sign", params: ["0x68", ALICE], chainId: "eip155:1" },
  ]);
  expect(rpc).toEqual(["eth_blockNumber"]);
});

test("asks the node of the app's `client`, when the config has that in place of `transports`", async () => {
  const { rpc, send } = await connected(createPhone(), () => "0x10", "client");
  await expect(send("eth_blockNumber")).resolves.toBe("0x10");
  expect(rpc).toEqual(["eth_blockNumber"]);
});

test("never sends a request to a node that only a wallet should see", async () => {
  const phone = createPhone();
  phone.methods = ["personal_sign"];
  const { rpc, send } = await connected(phone);
  for (const method of ["eth_sendTransaction", "eth_signTypedData_v4", "wallet_sendCalls"])
    await expect(send(method, [{}])).rejects.toMatchObject({ code: 4200 });
  expect(rpc).toEqual([]);
  expect(phone.requests).toEqual([]);
});

test("does not blame WalletConnect for what a node refuses", async () => {
  const { send } = await connected(createPhone(), () => {
    throw new Error("403 Forbidden: origin not allowed");
  });
  await expect(codeOf(send("eth_blockNumber"))).resolves.toBe("E_INTERNAL");
});

test("reports a request that the user declined", async () => {
  const phone = createPhone();
  const { send } = await connected(phone);
  for (const code of [4001, 5000]) {
    phone.respond = () => {
      // oxlint-disable-next-line typescript/only-throw-error -- WalletConnect sends bare objects.
      throw { code, message: "User rejected." };
    };
    await expect(codeOf(send("personal_sign", ["0x68", ALICE]))).resolves.toBe("E_USER_REJECTED");
  }
});

test("switches between approved chains without a prompt, and keeps the chain on reload", async () => {
  const { page, phone, reload, send } = await connected();
  await switchChain(page.config, { chainId: 8453 });
  expect(getConnection(page.config).chainId).toBe(8453);
  await send("personal_sign", ["0x68", ALICE]);
  expect(phone.requests).toEqual([expect.objectContaining({ chainId: "eip155:8453" })]);

  const reloaded = await reload();
  expect(getConnection(reloaded.config)).toMatchObject({ status: "connected", chainId: 8453 });
});

test("starts a new session on the app's first chain, whatever the last one was on", async () => {
  const { page } = await connected();
  await switchChain(page.config, { chainId: 8453 });
  await page.connector.disconnect();
  await page.connector.connect();
  await expect(page.connector.getChainId()).resolves.toBe(1);
});

test("changes the account along with the chain when the wallet has one for each", async () => {
  const phone = createPhone();
  phone.accountsOn = (chainId) => [chainId === 1 ? ALICE : BOB];
  const { page } = await connected(phone);
  expect(getConnection(page.config).address).toBe(ALICE);
  await switchChain(page.config, { chainId: 8453 });
  expect(getConnection(page.config)).toMatchObject({ address: BOB, chainId: 8453 });
});

describe("a wallet with other permissions on each chain", () => {
  const events = ["accountsChanged", "chainChanged"];
  function perChain() {
    const phone = createPhone();
    phone.namespaces = {
      "eip155:1": {
        accounts: [`eip155:1:${ALICE}`],
        methods: ["personal_sign", "wallet_sendCalls"],
        events,
      },
      "eip155:8453": { accounts: [`eip155:8453:${BOB}`], methods: ["personal_sign"], events },
    };
    return phone;
  }

  test("is only asked for what it approved on the chain in use", async () => {
    const { page, phone, send } = await connected(perChain());
    await expect(send("wallet_sendCalls", [{}])).resolves.toBe("0xsigned");

    await switchChain(page.config, { chainId: 8453 });
    await expect(send("wallet_sendCalls", [{}])).rejects.toMatchObject({
      code: 4200,
      message: expect.stringContaining("did not approve wallet_sendCalls"),
    });
    await expect(send("personal_sign", ["0x68", BOB])).resolves.toBe("0xsigned");
    expect(phone.requests.map(({ method, chainId }) => [method, chainId])).toEqual([
      ["wallet_sendCalls", "eip155:1"],
      ["personal_sign", "eip155:8453"],
    ]);
  });

  test("does not carry the account it picked on one chain over to another", async () => {
    const phone = createPhone();
    phone.accountsOn = (chainId) => (chainId === 1 ? [ALICE, BOB] : [ALICE]);
    const { page } = await connected(phone);
    const state = () => getConnection(page.config);
    await phone.emit("accountsChanged", [`eip155:1:${BOB}`]);
    await expect.poll(() => state().address).toBe(BOB);

    await switchChain(page.config, { chainId: 8453 });
    expect(state()).toMatchObject({ address: ALICE, chainId: 8453 });
    await switchChain(page.config, { chainId: 1 });
    expect(state()).toMatchObject({ address: BOB, chainId: 1 });
  });

  test("changes nothing here when its user picks an account on another chain", async () => {
    const { page, phone } = await connected();
    // Without a prefix, the account belongs to the chain that the event names.
    await phone.emit("accountsChanged", [BOB], 8453);
    await phone.emit("chainChanged", 8453, 8453);
    await expect.poll(() => getConnection(page.config).chainId).toBe(8453);
    expect(getConnection(page.config).address).toBe(BOB);
    await switchChain(page.config, { chainId: 1 });
    expect(getConnection(page.config).address).toBe(ALICE);
  });
});

test("asks the wallet to switch to a chain it did not approve", async () => {
  const phone = createPhone();
  phone.chains = [1];
  const { page } = await connected(phone);
  phone.respond = () => null;
  await switchChain(page.config, { chainId: 8453 });
  expect(phone.requests).toMatchObject([
    { method: "wallet_switchEthereumChain", params: [{ chainId: "0x2105" }] },
  ]);
  expect(getConnection(page.config).chainId).toBe(8453);
});

test("explains when the wallet cannot switch", async () => {
  const phone = createPhone();
  phone.chains = [1];
  phone.methods = ["personal_sign"];
  const { page } = await connected(phone);
  const code = await codeOf(switchChain(page.config, { chainId: 8453 }));
  expect(code).toBe("E_UNSUPPORTED_CHAIN");
  expect(getConnection(page.config).chainId).toBe(1);
});

test("follows the wallet when its user changes chain or account", async () => {
  const { page, phone } = await connected();
  const state = () => getConnection(page.config);
  for (const [data, chainId] of [
    [8453, 8453],
    ["0x1", 1],
    ["eip155:8453", 8453],
  ] as const) {
    await phone.emit("chainChanged", data);
    await expect.poll(() => state().chainId).toBe(chainId);
  }
  await phone.emit("accountsChanged", [`eip155:8453:${BOB}`], 8453);
  await expect.poll(() => state().address).toBe(BOB);
  await expect(page.connector.getAccounts()).resolves.toEqual([BOB]);
  await phone.update([ALICE], [1, 8453]);
  await expect.poll(() => state().address).toBe(ALICE);
});

test("drops the sessions that a new one replaces", async () => {
  const { browser, phone, page } = await connected();
  // The app forgot this session without ending it, as when the user clears cookies.
  const again = browser.load(walletConnectWallet({ projectId: unique("project") }));
  await page.connector.disconnect();
  await again.login();
  await expect.poll(() => phone.sessions()).toBe(1);
  expect(getConnection(again.config).status).toBe("connected");
});

test("does not restore a session that the wallet ended while the page was closed", async () => {
  const { page, phone, reload } = await connected();
  await phone.endSession();
  await expect.poll(() => getConnection(page.config).status).toBe("disconnected");
  const { config } = await reload();
  expect(getConnection(config).status).toBe("disconnected");
});

test("says so when an app keeps using a session that has ended", async () => {
  const { page, phone } = await connected();
  const provider = await page.connector.getProvider();
  await phone.endSession();
  await expect.poll(() => getConnection(page.config).status).toBe("disconnected");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi types every provider as `unknown`.
  const wallet = provider as { request(args: { method: string }): Promise<unknown> };
  await expect(codeOf(wallet.request({ method: "personal_sign" }))).resolves.toBe(
    "E_SESSION_EXPIRED",
  );
});
