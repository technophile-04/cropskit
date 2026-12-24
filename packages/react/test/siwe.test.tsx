// @vitest-environment jsdom
import type { SiweAdapter } from "@cropskit/core/siwe";
import { useSiwe } from "@cropskit/react/siwe";
import { mockWallet, type MockWalletOptions } from "@cropskit/testing";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type ReactNode, StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { type Address, type Hex, hexToString } from "viem";
import { createSiweMessage, parseSiweMessage } from "viem/siwe";
import type { CreateConnectorFn } from "wagmi";
import { connect, disconnect } from "wagmi/actions";
import { mainnet, sepolia } from "wagmi/chains";
import { type App, browser, deferred, find, Providers } from "./app.tsx";
import { ALICE, BOB, sign, siweServer } from "./siwe-server.ts";

afterEach(() => void vi.useRealTimers());

/** A wallet that signs. `personalSign` counts the prompts, and can be told to answer otherwise. */
function signingWallet(options: MockWalletOptions = {}) {
  const personalSign = vi.fn((message: string, address: Address): Promise<Hex> =>
    sign(message, address),
  );
  const answers = {
    // oxlint-disable-next-line typescript/no-explicit-any -- as `mockWallet` types them.
    personal_sign: ([data, address]: readonly any[]) => personalSign(hexToString(data), address),
  };
  const wallet = mockWallet({ accounts: [ALICE], answers, ...options });
  return Object.assign(wallet, { personalSign });
}

const inApp =
  (config: App) =>
  ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <Providers config={config}>{children}</Providers>
    </StrictMode>
  );

function open(adapter: SiweAdapter, wallets: CreateConnectorFn[], profile = browser()) {
  const config = profile.load(wallets);
  const { result, unmount } = renderHook(() => useSiwe(adapter), { wrapper: inApp(config) });
  return {
    config,
    unmount,
    session: () => result.current.session,
    act: (step: (siwe: ReturnType<typeof useSiwe>) => unknown) =>
      act(async () => void step(result.current)),
    is: (session: object) => waitFor(() => expect(result.current.session).toEqual(session)),
    fails: (code: string) =>
      waitFor(() =>
        expect(result.current.session).toMatchObject({ status: "failed", error: { code } }),
      ),
  };
}

const SIGNED_OUT = { status: "signed-out" };
const SIGNING = { status: "signing" };
const DISCONNECTED = { status: "disconnected" };
const signedIn = (address = ALICE) => ({ status: "signed-in", address });

type SignInRequest = { nonce: string; chainId: Hex; domain: string; uri: string };
type Answer = (request: SignInRequest) => unknown;

/** What a good wallet does with the request. */
const honest: Answer = async ({ nonce, chainId, domain, uri }) => {
  const message = createSiweMessage({
    address: ALICE,
    chainId: Number(chainId),
    domain,
    nonce,
    uri,
    version: "1",
  });
  return { message, signature: await sign(message, ALICE) };
};

/** An app whose user has a wallet connected, and is not signed in. */
async function connected(wallet = signingWallet(), server = siweServer()) {
  const app = open(server, [wallet]);
  await act(() => connect(app.config, { connector: find(app.config, "mock") }));
  await app.is(SIGNED_OUT);
  return { ...app, wallet, server };
}

/** The same, after signing in. */
async function signedInApp() {
  const app = await connected();
  await app.act((siwe) => siwe.signIn());
  await app.is(signedIn());
  return app;
}

describe("signing in", () => {
  test("has the user sign a message for this page, and the server check it", async () => {
    const app = await connected();
    await app.act(({ signIn }) => signIn({ statement: "Welcome." }));
    await app.is(signedIn());

    const [message = ""] = app.wallet.personalSign.mock.calls[0] ?? [];
    expect(parseSiweMessage(message)).toMatchObject({
      address: ALICE,
      chainId: mainnet.id,
      domain: window.location.host,
      nonce: "nonce00000001",
      statement: "Welcome.",
      uri: window.location.origin,
    });
    expect(app.server.session).toBe(ALICE);
  });

  test("asks once, however often and from wherever the user clicks", async () => {
    const wallet = signingWallet();
    const server = siweServer();
    const config = browser().load([wallet]);
    const both = () => [useSiwe(server), useSiwe(server)] as const;
    const { result } = renderHook(both, { wrapper: inApp(config) });
    await act(() => connect(config, { connector: find(config, "mock") }));
    await waitFor(() => expect(result.current[0].session).toEqual(SIGNED_OUT));

    const signature = deferred();
    wallet.personalSign.mockImplementationOnce(async (message, address) => {
      await signature.promise;
      return sign(message, address);
    });
    const click = () =>
      act(async () => {
        const [one, two] = result.current;
        one.signIn();
        two.signIn();
        one.signIn();
      });
    await click();
    await waitFor(() => expect(wallet.personalSign).toHaveBeenCalled());
    await click();
    await act(async () => signature.resolve());
    await waitFor(() => expect(result.current[1].session).toEqual(signedIn()));
    await act(async () => result.current[0].signIn());
    expect(server.getNonce).toHaveBeenCalledTimes(1);
    expect(wallet.personalSign).toHaveBeenCalledTimes(1);
    expect(server.verify).toHaveBeenCalledTimes(1);
  });

  test("lets a user who declined try again", async () => {
    const app = await connected();
    app.wallet.personalSign.mockRejectedValueOnce(Object.assign(new Error("No."), { code: 4001 }));
    await app.act(({ signIn }) => signIn());
    await app.fails("E_USER_REJECTED");
    await app.act(({ cancel }) => cancel());
    expect(app.session()).toEqual(SIGNED_OUT);
    await app.act(({ signIn }) => signIn());
    await app.is(signedIn());
  });

  test("reports a server that refuses, breaks or sends no nonce", async () => {
    const app = await connected();
    app.server.verify.mockResolvedValueOnce(false);
    await app.act(({ signIn }) => signIn());
    await app.fails("E_SIGN_IN_FAILED");

    const cause = new Error("503");
    app.server.verify.mockRejectedValueOnce(cause);
    await app.act(({ signIn }) => signIn());
    await waitFor(() => expect(app.session()).toMatchObject({ error: { cause } }));

    app.server.getNonce.mockResolvedValueOnce("");
    await app.act(({ signIn }) => signIn());
    await waitFor(() =>
      expect(app.session()).toMatchObject({ error: { cause: { name: /Siwe/ } } }),
    );
    expect(app.wallet.personalSign).toHaveBeenCalledTimes(2);
  });

  test("gives up on a server that never answers, and tells it so", async () => {
    const app = await connected();
    app.server.getNonce.mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers();
    await app.act(({ signIn }) => signIn());
    expect(app.session()).toEqual(SIGNING);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(app.session()).toMatchObject({ status: "failed", error: { code: "E_SIGN_IN_FAILED" } });
    expect(app.server.getNonce.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });

  test("gives up on a wallet that never answers", async () => {
    const app = await connected();
    app.wallet.personalSign.mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers();
    await app.act(({ signIn }) => signIn());
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(app.session()).toEqual(SIGNING);
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(app.session()).toMatchObject({ status: "failed", error: { code: "E_CONNECT_TIMEOUT" } });
  });

  test("asks for nothing on a chain that the app does not have", async () => {
    const wallet = signingWallet({ chainId: 999_999 });
    const app = await connected(wallet);
    await app.act(({ signIn }) => signIn());
    await app.fails("E_UNSUPPORTED_CHAIN");
    expect(wallet.personalSign).not.toHaveBeenCalled();
  });
});

describe("an attempt that no longer counts", () => {
  type Wallet = ReturnType<typeof signingWallet>;
  test.each<[string, (wallet: Wallet) => void, object]>([
    ["changes account", (wallet) => wallet.emitAccountsChanged([BOB]), SIGNED_OUT],
    ["changes chain", (wallet) => wallet.emitChainChanged(sepolia.id), SIGNED_OUT],
    ["disconnects", (wallet) => wallet.emitAccountsChanged([]), DISCONNECTED],
  ])("is dropped when the user %s", async (_, interrupt, next) => {
    const app = await connected();
    const signature = deferred<Hex>();
    app.wallet.personalSign.mockReturnValueOnce(signature.promise);
    await app.act(({ signIn }) => signIn());
    await waitFor(() => expect(app.wallet.personalSign).toHaveBeenCalled());

    act(() => interrupt(app.wallet));
    await app.is(next);
    await act(async () => signature.resolve("0x12"));
    expect(app.session()).toEqual(next);
    expect(app.server.verify).not.toHaveBeenCalled();
  });

  test("is dropped when the user cancels, while asking for the nonce too", async () => {
    const app = await connected();
    app.server.getNonce.mockReturnValueOnce(new Promise(() => {}));
    await app.act(({ signIn }) => signIn());
    await waitFor(() => expect(app.server.getNonce).toHaveBeenCalled());
    await app.act(({ cancel }) => cancel());
    expect(app.session()).toEqual(SIGNED_OUT);
    expect(app.server.getNonce.mock.calls[0]?.[0].signal.aborted).toBe(true);

    await app.act(({ signIn }) => signIn());
    await app.is(signedIn());
  });

  test("leaves no session behind when the server was already checking it", async () => {
    const app = await connected();
    const check = app.server.verify.getMockImplementation();
    const slow = deferred();
    app.server.verify.mockImplementationOnce(async (payload) => {
      const isValid = await check?.(payload);
      await slow.promise;
      return Boolean(isValid);
    });
    const ending = deferred();
    const end = app.server.signOut.getMockImplementation();
    app.server.signOut.mockImplementationOnce(async () => {
      await ending.promise;
      await end?.();
    });
    await app.act(({ signIn }) => signIn());
    await waitFor(() => expect(app.server.session).toBe(ALICE));
    await app.act(({ cancel }) => cancel());
    expect(app.session()).toEqual(SIGNED_OUT);

    // The next one waits for that, or its own session would be the one that ends.
    await app.act(({ signIn }) => signIn());
    expect(app.server.getNonce).toHaveBeenCalledTimes(1);
    await act(async () => ending.resolve());
    await app.is(signedIn());
    await act(async () => slow.resolve());
    expect(app.server.session).toBe(ALICE);
  });
});

describe("a session", () => {
  test("ends when the user signs out", async () => {
    const app = await signedInApp();
    await app.act(({ signOut }) => signOut());
    await app.is(SIGNED_OUT);
    expect(app.server.session).toBeUndefined();
  });

  test("is still reported when the server could not end it", async () => {
    const app = await signedInApp();
    app.server.signOut.mockRejectedValueOnce(new Error("503"));
    await app.act(({ signOut }) => signOut());
    await app.fails("E_SIGN_IN_FAILED");
    await app.act(({ cancel }) => cancel());
    expect(app.session()).toEqual(signedIn());
  });

  test("ends on the server when the user disconnects, also after leaving the page's hook", async () => {
    const app = await signedInApp();
    app.unmount();
    await act(() => disconnect(app.config));
    await waitFor(() => expect(app.server.session).toBeUndefined());
  });

  test("ends when the user changes account, and never shows as the other one's", async () => {
    const app = await signedInApp();
    const seen: unknown[] = [];
    app.server.signOut.mockImplementationOnce(async () => {
      seen.push(app.session());
      app.server.session = undefined;
    });
    act(() => app.wallet.emitAccountsChanged([BOB]));
    expect(app.session()).toEqual({ status: "loading" });
    await app.is(SIGNED_OUT);
    expect(seen).toEqual([{ status: "loading" }]);
    expect(app.server.session).toBeUndefined();
  });

  test("ends when the user changes account, with a server that cannot say who is signed in", async () => {
    const server = siweServer();
    const { getNonce, verify, signOut } = server;
    const wallet = signingWallet();
    const app = open({ getNonce, verify, signOut }, [wallet]);
    await act(() => connect(app.config, { connector: find(app.config, "mock") }));
    await app.is(SIGNED_OUT);
    await app.act((siwe) => siwe.signIn());
    await app.is(signedIn());
    act(() => wallet.emitAccountsChanged([BOB]));
    await app.is(SIGNED_OUT);
    expect(server.session).toBeUndefined();
  });

  test("ends when the user moves to another wallet, but does not sign in there", async () => {
    const server = siweServer();
    const other = signingWallet({ id: "other", accounts: [BOB] });
    const app = open(server, [signingWallet(), other]);
    await act(() => connect(app.config, { connector: find(app.config, "mock") }));
    await app.is(SIGNED_OUT);
    await app.act((siwe) => siwe.signIn());
    await app.is(signedIn());

    other.personalSign.mockRejectedValueOnce(Object.assign(new Error("No."), { code: 4001 }));
    const move = () => app.act((siwe) => siwe.signIn({ connector: find(app.config, "other") }));
    await move();
    await app.fails("E_USER_REJECTED");
    expect(server.session).toBeUndefined();
    await move();
    await app.is(signedIn(BOB));
    expect(server.session).toBe(BOB);
  });

  test("survives a change of chain, unless the server ended it", async () => {
    const app = await signedInApp();
    act(() => app.wallet.emitChainChanged(sepolia.id));
    expect(app.session()).toEqual(signedIn());
    await waitFor(() => expect(app.server.getSession).toHaveBeenCalledTimes(2));
    expect(app.session()).toEqual(signedIn());

    app.server.getSession.mockRejectedValueOnce(new Error("offline"));
    await act(async () => app.wallet.emitChainChanged(mainnet.id));
    expect(app.session()).toEqual(signedIn());

    app.server.session = undefined;
    act(() => app.wallet.emitChainChanged(sepolia.id));
    await app.is(SIGNED_OUT);
  });

  test("survives an app that has wagmi reconnect while the server is being asked", async () => {
    const app = await signedInApp();
    const answer = deferred<{ address: string }>();
    app.server.getSession.mockReturnValueOnce(answer.promise);
    act(() => app.wallet.emitChainChanged(sepolia.id));
    await waitFor(() => expect(app.server.getSession).toHaveBeenCalledTimes(2));

    act(() => app.config.setState((state) => ({ ...state, status: "reconnecting" })));
    await act(async () => answer.resolve({ address: ALICE }));
    act(() => app.config.setState((state) => ({ ...state, status: "connected" })));
    await app.is(signedIn());
    expect(app.server.signOut).not.toHaveBeenCalled();
    expect(app.server.session).toBe(ALICE);
  });

  test("survives a reload", async () => {
    const profile = browser();
    const wallet = signingWallet();
    const server = siweServer();
    const before = open(server, [wallet], profile);
    await act(() => connect(before.config, { connector: find(before.config, "mock") }));
    await before.is(SIGNED_OUT);
    await before.act((siwe) => siwe.signIn());
    await before.is(signedIn());

    // The browser keeps the cookie, and the page builds its adapter anew.
    const after = open({ ...server }, [wallet], profile);
    expect(after.session()).toEqual({ status: "loading" });
    await after.is(signedIn());
    expect(wallet.personalSign).toHaveBeenCalledTimes(1);
  });

  test("of another account is not this one's", async () => {
    const server = siweServer();
    server.session = BOB;
    const app = open(server, [signingWallet()]);
    await act(() => connect(app.config, { connector: find(app.config, "mock") }));
    await app.is(SIGNED_OUT);
    expect(server.session).toBeUndefined();
  });

  test("works with a server that can only issue nonces and verify", async () => {
    const { getNonce, verify } = siweServer();
    const wallet = signingWallet();
    const app = open({ getNonce, verify }, [wallet]);
    await act(() => connect(app.config, { connector: find(app.config, "mock") }));
    await app.is(SIGNED_OUT);
    await app.act((siwe) => siwe.signIn());
    await app.is(signedIn());
    await app.act((siwe) => siwe.signOut());
    await app.is(SIGNED_OUT);
  });
});

describe("connecting and signing in at once (ERC-7846)", () => {
  /** A wallet that takes capabilities with the connection. `answer` is what it gives for them. */
  function oneStepWallet(answer: Answer, options: MockWalletOptions = {}) {
    const wallet = signingWallet(options);
    const connector: CreateConnectorFn = (config) => {
      const inner = wallet(config);
      const plain = inner.connect.bind(inner);
      const connectWith = async (parameters: {
        capabilities?: { signInWithEthereum?: SignInRequest };
        withCapabilities?: boolean;
      }) => {
        const wanted = parameters.capabilities?.signInWithEthereum;
        const { accounts, chainId } = await plain();
        const signInWithEthereum = wanted && (await answer(wanted));
        return {
          accounts: parameters.withCapabilities
            ? accounts.map((address) => ({ address, capabilities: { signInWithEthereum } }))
            : accounts,
          chainId,
        };
      };
      return Object.assign(inner, { connect: connectWith });
    };
    return Object.assign(connector, { personalSign: wallet.personalSign });
  }

  async function disconnected(answer: Answer, options?: MockWalletOptions) {
    const wallet = oneStepWallet(answer, options);
    const server = siweServer();
    const app = open(server, [wallet]);
    await app.is(DISCONNECTED);
    const connector = find(app.config, "mock");
    return { ...app, wallet, server, connector };
  }

  test("takes one prompt", async () => {
    const app = await disconnected(honest);
    await app.act(({ signIn }) => signIn({ connector: app.connector }));
    await app.is(signedIn());
    expect(app.config.state.status).toBe("connected");
    expect(app.wallet.personalSign).not.toHaveBeenCalled();
    expect(app.server.getNonce).toHaveBeenCalledTimes(1);
    expect(app.server.session).toBe(ALICE);
  });

  test.each<[string, Answer]>([
    ["does not know how", () => undefined],
    ["reports an error", () => ({ code: 4200, message: "No." })],
    ["signs for another nonce", (request) => honest({ ...request, nonce: "stale00000" })],
    ["signs for another website", (request) => honest({ ...request, domain: "evil.example" })],
  ])("asks for an ordinary signature when the wallet %s", async (_, answer) => {
    const app = await disconnected(answer);
    await app.act(({ signIn }) => signIn({ connector: app.connector }));
    await app.is(signedIn());
    expect(app.wallet.personalSign).toHaveBeenCalledTimes(1);
    expect(app.server.verify).toHaveBeenCalledTimes(1);
  });

  test("stays disconnected when the user cancels, even if the wallet approves later", async () => {
    const answer = deferred<unknown>();
    const app = await disconnected(() => answer.promise);
    await app.act(({ signIn }) => signIn({ connector: app.connector }));
    expect(app.session()).toEqual(SIGNING);
    await app.act(({ cancel }) => cancel());
    expect(app.session()).toEqual(DISCONNECTED);
    await act(async () => answer.resolve(undefined));
    expect(app.config.state.status).toBe("disconnected");
    expect(app.session()).toEqual(DISCONNECTED);
  });

  test("reports a user who declined to connect", async () => {
    const failOnConnect = Object.assign(new Error("No."), { code: 4001 });
    const app = await disconnected(honest, { failOnConnect });
    await app.act(({ signIn }) => signIn({ connector: app.connector }));
    await app.fails("E_USER_REJECTED");
    expect(app.server.verify).not.toHaveBeenCalled();
    // `wagmi` reports every little change, and none of them dismisses the failure.
    act(() => app.config.setState((state) => ({ ...state })));
    expect(app.session()).toMatchObject({ status: "failed" });
  });
});

test("an adapter made on every render does not start over on every render", async () => {
  const server = siweServer();
  const config = browser().load([signingWallet()]);
  const { result, rerender } = renderHook(() => useSiwe({ ...server }), { wrapper: inApp(config) });
  await act(() => connect(config, { connector: find(config, "mock") }));
  await waitFor(() => expect(result.current.session).toEqual(SIGNED_OUT));
  const asked = server.getSession.mock.calls.length;
  rerender();
  await act(async () => result.current.signIn());
  await waitFor(() => expect(result.current.session).toEqual(signedIn()));
  expect(server.getSession).toHaveBeenCalledTimes(asked);
});

test("renders as loading on a server, and asks nobody", () => {
  const server = siweServer();
  const Status = () => useSiwe(server).session.status;
  const html = renderToString(
    <Providers config={browser().load([signingWallet()])}>
      <Status />
    </Providers>,
  );
  expect(html).toBe("loading");
  expect(server.getSession).not.toHaveBeenCalled();
});
