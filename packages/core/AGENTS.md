# @cropskit/core

Headless wallet connection for `wagmi` v3 and `viem` v2. It adds no store: connection state lives in your `wagmi` config, and these functions read it or act on it. It has no dependencies and no React.

## Two entry points

- `@cropskit/core/config` is for `wagmi` config files and server code.
- `@cropskit/core` has everything in `/config`, plus the functions that act on a connection.

Neither touches the browser when imported.

## Set up

Any `wagmi` connector works as it is. Use `wallet()` only to change how one is presented.

```ts
import { createConfig, http, injected } from "@wagmi/core";
import { wallet } from "@cropskit/core/config";
import { mainnet } from "viem/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [wallet(injected(), { group: "installed" })],
  transports: { [mainnet.id]: http() },
});
```

`WalletMeta` has three optional fields:

- `presents`: `"external"` if the wallet opens its own UI, so yours should step aside. Default `"inline"`.
- `group`: the picker section, such as `"installed"`, `"mobile"` or `"social"`.
- `listed`: `false` hides the wallet from the picker. It can still reconnect.

## Restore and disconnect

Use these instead of `wagmi`'s `reconnect` and `disconnect`. In React, also set `<WagmiProvider reconnectOnMount={false}>`, or `wagmi` restores every authorized wallet by itself.

```ts
import { disconnectWallet, restoreSession } from "@cropskit/core";
import type { Config } from "@wagmi/core";

export async function onPageLoad(config: Config): Promise<void> {
  const { restored, failures } = await restoreSession(config);
  for (const { connector, error } of failures) console.warn(connector.name, error.code);
  console.log(`${restored.length} restored`);
}

export async function onDisconnectClick(config: Config): Promise<void> {
  await disconnectWallet(config);
}
```

- `restoreSession` reopens only the last-used wallet, never opens wallet UI, and gives a wallet 3 seconds to answer. Change that with `deadlineMs`. Pass `multiConnection: true` to restore every authorized wallet.
- `disconnectWallet` ends every connection, even if a wallet fails to log out.
- Neither rejects. Problems with a wallet are listed in `failures`.

## Read the state

`projectWalletState(config)` returns `loading`, `disconnected`, `connected` or `unsupported-chain`. Prefer it to `wagmi`'s `status`, which can say `connected` for a stored session that no wallet has confirmed. It returns a new object on each call.

```ts
import { projectWalletState } from "@cropskit/core";
import type { Config } from "@wagmi/core";

export function label(config: Config): string {
  const wallet = projectWalletState(config);
  switch (wallet.status) {
    case "loading":
      return "…";
    case "disconnected":
      return "Connect";
    case "connected":
      return `${wallet.address} on ${wallet.chain.name}`;
    case "unsupported-chain":
      return `Switch from chain ${wallet.chainId}`;
  }
}
```

## Build a picker

`orderWallets(config, { recentConnectorId })` returns the connectors to show: installed wallets first, the most recently used one ahead of its peers, and one row per wallet. Call it again when `config.connectors` changes, because extensions can announce themselves late.

Track the user's current try with `transition`. Give each `start` and `retry` a new `attemptId`, and reports from older attempts are ignored.

```ts
import { connect, type Config, type Connector } from "@wagmi/core";
import { type ConnectAttempt, normalizeError, transition } from "@cropskit/core";

let attempt: ConnectAttempt = { status: "idle" };

export async function onWalletClick(config: Config, connector: Connector): Promise<void> {
  const attemptId = crypto.randomUUID();
  attempt = transition(attempt, { type: "start", attemptId, connector });
  try {
    await connect(config, { connector });
    attempt = transition(attempt, { type: "succeeded", attemptId });
  } catch (error) {
    attempt = transition(attempt, { type: "failed", attemptId, error: normalizeError(error) });
  }
}
```

Core does not run timers for an attempt. Send `delayed` when you want to show a hint, and `cancel` when the user gives up.

## Errors

`normalizeError(error)` turns anything thrown by a wallet, `viem` or `wagmi` into a `CropsKitError`. Branch on `code`, show `message`, and follow `remediation`. Every code is listed in [docs/errors.md](docs/errors.md).

## Test without a browser extension

Use `mockWallet()` and the Hostile Wallets from `@cropskit/testing` rather than writing a fake wallet.
