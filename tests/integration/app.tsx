import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach } from "vite-plus/test";
import { type Config, type Connector, createStorage, WagmiProvider } from "wagmi";

afterEach(cleanup);

// jsdom has no layout, so there is nothing to observe either.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

/** Storage that lasts as long as the test. */
export function memory() {
  const items = new Map<string, string>();
  return createStorage({
    storage: {
      getItem: (key) => items.get(key),
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    },
  });
}

/** Renders an app the way the package guides say. */
export function open(config: Config, children: ReactNode) {
  return render(
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    </WagmiProvider>,
  );
}

export function find(config: Config, id: string): Connector {
  const connector = config.connectors.find((candidate) => candidate.id === id);
  if (!connector) throw new Error(`The app has no connector "${id}"`);
  return connector;
}
