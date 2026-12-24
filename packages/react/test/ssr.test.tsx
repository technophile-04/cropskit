// @vitest-environment jsdom
import { useWallet } from "@cropskit/react";
import { mockWallet, type MockWallet } from "@cropskit/testing";
import { act } from "@testing-library/react";
import { type ReactNode, Suspense, use } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  cookieStorage,
  cookieToInitialState,
  createConfig,
  createStorage,
  http,
  useChainId,
} from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";
import { connect } from "wagmi/actions";
import { type App, deferred, find, Providers } from "./app.tsx";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

const clearCookies = () => {
  for (const cookie of document.cookie.split("; "))
    document.cookie = `${cookie.split("=")[0]}=;max-age=-1;path=/`;
};
beforeEach(clearCookies);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** What an app calls once per request on the server, and once per page in the browser. */
const createAppConfig = (wallet: MockWallet): App =>
  createConfig({
    chains: [mainnet, sepolia],
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
    connectors: [wallet],
    ssr: true,
    storage: createStorage({ storage: cookieStorage }),
  });

/** A visitor whose browser holds the cookies of a wallet they connected earlier. */
async function returningVisitor(address: typeof ALICE | typeof BOB, chainId: 1 | 11_155_111) {
  const wallet = mockWallet({ accounts: [address], chainId });
  const config = createAppConfig(wallet);
  await connect(config, { connector: find(config, "mock") });
  const cookies = document.cookie;
  clearCookies();
  return { wallet, cookies };
}

async function onServer<T>(render: () => Promise<T>): Promise<T> {
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("document", undefined);
  try {
    return await render();
  } finally {
    vi.unstubAllGlobals();
  }
}

type Visitor = Awaited<ReturnType<typeof returningVisitor>>;

/** The wallet as a page sees it in its first flush, and again behind a Suspense boundary. */
function Page({ gate, seen }: { gate: Promise<void>; seen?: string[] }) {
  const { status } = useWallet();
  seen?.push(status);
  return (
    <main>
      <p>{`${status} on ${useChainId()}`}</p>
      <Suspense>
        <Late gate={gate} />
      </Suspense>
    </main>
  );
}
function Late({ gate }: { gate: Promise<void> }) {
  use(gate);
  const wallet = useWallet();
  return <p>{`${"address" in wallet ? wallet.address : wallet.status} on ${useChainId()}`}</p>;
}

const app = ({ wallet }: Visitor, cookies: string | null, page: ReactNode) => {
  const config = createAppConfig(wallet);
  return (
    <Providers config={config} initialState={cookieToInitialState(config, cookies)}>
      {page}
    </Providers>
  );
};

test("concurrent requests with different cookies keep to their own session", async () => {
  const visitors = [
    await returningVisitor(ALICE, sepolia.id),
    await returningVisitor(BOB, mainnet.id),
  ];
  const pages = await onServer(async () => {
    const { promise: gate, resolve: open } = deferred();
    const responses = await Promise.all(
      visitors.map(async (visitor) =>
        renderToReadableStream(app(visitor, visitor.cookies, <Page gate={gate} />)),
      ),
    );
    // Both pages have sent their first part by now, and both are waiting to send the rest.
    open();
    return Promise.all(responses.map((stream) => new Response(stream).text()));
  });
  expect(pages.map((html) => html.match(/\w+ on \d+/g))).toEqual([
    ["loading on 11155111", "loading on 11155111"],
    ["loading on 1", "loading on 1"],
  ]);
});

test.each([
  ["a page rendered from the visitor's cookies", ALICE, sepolia.id, true],
  ["another visitor's", BOB, mainnet.id, true],
  ["a static page, exported without cookies", ALICE, mainnet.id, false],
] as const)(
  "%s hydrates cleanly, straight into their session",
  async (_, address, chainId, ssr) => {
    // React complains that this one process is both server and browser. That much is true.
    const complaints: unknown[] = [];
    vi.spyOn(console, "error").mockImplementation((message: unknown) => {
      if (!String(message).startsWith("Detected multiple renderers")) complaints.push(message);
    });
    const visitor = await returningVisitor(address, chainId);
    const cookies = ssr ? visitor.cookies : null;
    const gate = Promise.resolve();
    const container = document.createElement("div");
    container.innerHTML = await onServer(async () => {
      const stream = await renderToReadableStream(app(visitor, cookies, <Page gate={gate} />));
      await stream.allReady;
      return new Response(stream).text();
    });
    expect(container.textContent).toBe(`loading on ${chainId}`.repeat(2));

    for (const cookie of visitor.cookies.split("; ")) document.cookie = cookie;
    const seen: string[] = [];
    const root = await act(async () =>
      hydrateRoot(container, app(visitor, cookies, <Page gate={gate} seen={seen} />), {
        onRecoverableError: (error) => complaints.push(error),
      }),
    );
    await expect.poll(() => container.textContent).toContain(`${address} on ${chainId}`);
    expect([...new Set(seen)]).toEqual(["loading", "connected"]);
    expect(complaints).toEqual([]);
    act(() => root.unmount());
  },
);
