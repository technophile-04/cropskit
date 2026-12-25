import {
  type Config,
  type CreateConnectorFn,
  createConfig,
  createStorage,
  noopStorage,
} from "wagmi";
import { base, mainnet, sepolia } from "wagmi/chains";
import { demoChain } from "./demo-chain";

type SandboxOptions = {
  connectors?: CreateConnectorFn[];
  /** What the browser keeps from one visit to the next. Without it, nothing is kept. */
  memory?: Map<string, string>;
  /** The id of the wallet that this browser used last, before the page loaded. */
  recent?: string;
  /** Listens for extensions. Pair it with `hearOnly`, or it finds those of the visitor. */
  discovers?: boolean;
};

const storageOn = (memory: Map<string, string>) => ({
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
});

/** The config of an app inside this page, which never asks a network for anything. */
export function sandboxConfig(options: SandboxOptions = {}): Config {
  const { connectors = [], recent, discovers = false } = options;
  const memory = options.memory ?? (recent === undefined ? undefined : new Map<string, string>());
  const storage = createStorage({ storage: memory ? storageOn(memory) : noopStorage });
  if (recent !== undefined) void storage.setItem("recentConnectorId", recent);
  const chain = demoChain();
  return createConfig({
    chains: [mainnet, base, sepolia],
    connectors,
    transports: { [mainnet.id]: chain, [base.id]: chain, [sepolia.id]: chain },
    // It answers plain requests, not a multicall.
    batch: { multicall: false },
    multiInjectedProviderDiscovery: discovers,
    ssr: true,
    storage,
  });
}
