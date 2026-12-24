import "@cropskit/ui/styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axe from "axe-core";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import {
  createConfig,
  type CreateConnectorFn,
  createStorage,
  custom,
  type State,
  WagmiProvider,
} from "wagmi";
import { base, mainnet } from "wagmi/chains";

export const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const ALICE_SHORT = "0xf39F…2266";

let cleanUp: (() => void) | undefined;
afterEach(() => {
  cleanUp?.();
  cleanUp = undefined;
  document.body.removeAttribute("style");
  document.documentElement.removeAttribute("class");
});

type RpcRequest = { method: string; params?: unknown };

/** Renders UI in an app with these wallets. `rpc` answers what the app asks the chain. */
export function render(
  ui: ReactNode,
  connectors: CreateConnectorFn[] = [],
  rpc: (request: RpcRequest) => Promise<unknown> = () => Promise.reject(new Error("No RPC here.")),
) {
  const items = new Map<string, string>();
  const transport = custom({ request: rpc }, { retryCount: 0 });
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: transport, [base.id]: transport },
    connectors,
    // One request per question, so that `rpc` can answer without unpacking a multicall.
    batch: { multicall: false },
    ssr: true,
    storage: createStorage({
      storage: {
        getItem: (key) => items.get(key),
        setItem: (key, value) => void items.set(key, value),
        removeItem: (key) => void items.delete(key),
      },
    }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <WagmiProvider config={config} reconnectOnMount={false}>
        <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      </WagmiProvider>
    </StrictMode>,
  );
  cleanUp = () => {
    root.unmount();
    container.remove();
  };
  return { config, connectedIds: () => connectedIds(config.state) };
}

const connectedIds = ({ connections }: State): string[] =>
  [...connections.values()].map(({ connector }) => connector.id);

/** The element that carries a slot of the published DOM contract. */
export function slot(name: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
  if (!found) throw new Error(`Nothing on the page has data-slot="${name}"`);
  return found;
}
export const hasSlot = (name: string): boolean =>
  document.querySelector(`[data-slot="${name}"]`) !== null;

export const connectButton = page.getByRole("button", { name: "Connect wallet" });
export const dialog = page.getByRole("dialog");

/** Lets transitions finish, so that measurements and contrast checks see the settled page. */
export async function settled(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await Promise.allSettled(
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .map(({ finished }) => finished),
  );
}

export async function expectAccessible(): Promise<void> {
  await settled();
  const { violations } = await axe.run(document, {
    // The test page is a bare document, so rules about whole pages have nothing to say.
    rules: {
      "landmark-one-main": { enabled: false },
      "page-has-heading-one": { enabled: false },
      region: { enabled: false },
    },
  });
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ html, failureSummary }) => [html, failureSummary]),
    })),
  ).toEqual([]);
}

/** Every control is large enough to hit with a finger, and nothing sticks out sideways. */
export async function expectTouchable(): Promise<void> {
  await settled();
  const small = [
    ...document.querySelectorAll<HTMLElement>(
      "[data-cropskit] :is(a, button), button[data-cropskit]",
    ),
  ]
    .map((control) => ({
      control: control.outerHTML.slice(0, 90),
      box: control.getBoundingClientRect(),
    }))
    .filter(({ box }) => box.width < 43.9 || box.height < 43.9);
  expect(small).toEqual([]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  for (const surface of document.querySelectorAll("[data-cropskit]"))
    expect(surface.scrollWidth, surface.outerHTML.slice(0, 90)).toBeLessThanOrEqual(
      surface.clientWidth + 1,
    );
}
