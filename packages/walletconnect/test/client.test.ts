import { type Connector, createConfig, http } from "@wagmi/core";
import { restoreSession } from "@cropskit/core";
import type * as Package from "@cropskit/walletconnect";
import { mainnet } from "viem/chains";
import { beforeEach, expect, onTestFinished, test, vi } from "vite-plus/test";

/** Counts what the package does with the SDK, without any of the SDK itself. */
const sdk = vi.hoisted(() => ({ imports: 0, init: vi.fn() }));
vi.mock("@walletconnect/universal-provider", () => {
  sdk.imports += 1;
  return { UniversalProvider: { init: sdk.init } };
});

beforeEach(() => {
  sdk.imports = 0;
  sdk.init.mockReset().mockRejectedValue(new Error("This test only looks at how the SDK starts."));
  vi.resetModules();
});

/** Runs the app's module graph again, as a page load or a hot update does. */
async function load(projectId: string, options: Partial<Package.WalletConnectOptions> = {}) {
  const { walletConnectWallet } = await import("@cropskit/walletconnect");
  const config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    connectors: [walletConnectWallet({ projectId, ...options })],
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  return { config, connect: () => connector.connect().catch(() => undefined), connector };
}

test("does not even import the SDK until the user connects", async () => {
  const { config, connector, connect } = await load("lazy");
  await restoreSession(config);
  await connector.isAuthorized();
  await connector.getProvider();
  await connector.disconnect();
  expect(sdk).toMatchObject({ imports: 0 });

  await connect();
  expect(sdk).toMatchObject({ imports: 1 });
});

test("starts the SDK with telemetry off", async () => {
  await (await load("private")).connect();
  expect(sdk.init).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ projectId: "private", telemetryEnabled: false }),
  );
});

test("describes the app only in the words the app chose", async () => {
  await (await load("anonymous")).connect();
  expect(sdk.init.mock.lastCall?.[0]).not.toHaveProperty("metadata");

  const metadata = { name: "App", description: "", url: "https://app.example", icons: [] };
  await (await load("named", { metadata })).connect();
  expect(sdk.init).toHaveBeenLastCalledWith(expect.objectContaining({ metadata }));
});

test("starts one client per project id, across configs and hot updates", async () => {
  sdk.init.mockReturnValue(new Promise(() => {}));
  const [first, second] = [await load("shared"), await load("shared")];
  void first.connect();
  void second.connect();
  vi.resetModules();
  const updated = await load("shared");
  void updated.connect();
  await vi.waitFor(() => expect(sdk.init).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sdk.init).toHaveBeenCalledTimes(1);

  void (await load("other")).connect();
  await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(2));
});

test("starts again after a failed start", async () => {
  const { connect } = await load("flaky");
  await connect();
  await connect();
  expect(sdk.init).toHaveBeenCalledTimes(2);
});

test("gives a start that hangs ten seconds, then lets the user try again", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  sdk.init.mockReturnValueOnce(new Promise(() => {}));
  const { connect } = await load("wedged");
  const first = connect();
  await vi.advanceTimersByTimeAsync(10_000);
  await first;
  await connect();
  expect(sdk.init).toHaveBeenCalledTimes(2);
});

test("uses a client that starts late in place of starting another", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  sdk.init.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 11_000));
    return { client: {} };
  });
  const { connect } = await load("slow");
  const first = connect();
  await vi.advanceTimersByTimeAsync(10_000);
  await first;
  await vi.advanceTimersByTimeAsync(1_000);
  await connect();
  expect(sdk.init).toHaveBeenCalledTimes(1);
});
