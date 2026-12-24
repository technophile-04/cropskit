import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach } from "vite-plus/test";
import {
  type Connector,
  createConfig,
  type CreateConnectorFn,
  createStorage,
  custom,
  http,
  type State,
  type Transport,
  WagmiProvider,
} from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";

afterEach(cleanup);

/** What a chain's node says to every request. Without it, requests go to the real one. */
const node = (answer: unknown): Transport =>
  answer === undefined ? http() : custom({ request: async () => answer });

type LoadOptions = { ssr?: boolean; nodes?: Record<number, unknown> };

/** A browser profile: what survives a reload. The wallets passed to `load` keep their own state. */
export function browser() {
  const items = new Map<string, string>();
  const load = (connectors: CreateConnectorFn[], { ssr = true, nodes = {} }: LoadOptions = {}) =>
    createConfig({
      chains: [mainnet, sepolia],
      transports: { [mainnet.id]: node(nodes[mainnet.id]), [sepolia.id]: node(nodes[sepolia.id]) },
      connectors,
      ssr,
      storage: createStorage({
        storage: {
          getItem: (key) => items.get(key),
          setItem: (key, value) => void items.set(key, value),
          removeItem: (key) => void items.delete(key),
        },
      }),
    });
  return { load };
}
export type App = ReturnType<ReturnType<typeof browser>["load"]>;

/** The providers an app has around it, set up the way the package guide says. */
export function Providers(props: {
  config: App;
  initialState?: State | undefined;
  children: ReactNode;
}) {
  return (
    <WagmiProvider config={props.config} initialState={props.initialState} reconnectOnMount={false}>
      <QueryClientProvider client={new QueryClient()}>{props.children}</QueryClientProvider>
    </WagmiProvider>
  );
}

export function find(config: App, id: string): Connector {
  const connector = config.connectors.find((candidate) => candidate.id === id);
  if (!connector) throw new Error(`The app has no connector "${id}"`);
  return connector;
}

const noop = () => {};

export function deferred<T = void>() {
  let resolve: (value: T) => void = noop;
  const promise = new Promise<T>((settle) => void (resolve = settle));
  return { promise, resolve: (value: T) => resolve(value) };
}
