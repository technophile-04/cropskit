# @cropskit/core

Headless wallet connection for `wagmi` v3 and `viem` v2. It adds no store: connection state lives in your `wagmi` config, and these functions read it or act on it. It has no dependencies and no React.

## Entry points

- `@cropskit/core/config` is for `wagmi` config files and server code.
- `@cropskit/core` has everything in `/config`, plus the functions that act on a connection.
- `@cropskit/core/pairing` reaches wallets on another device, and draws QR codes.
- `@cropskit/core/session` turns the login of an authentication product into a wallet.
- `@cropskit/core/capabilities` asks what a wallet can do: EIP-5792 batches, ERC-7677 paymasters, EIP-7702.
- `@cropskit/core/siwe` signs users in, on the server too.
- `@cropskit/core/experimental/` has `erc7715`, `erc7811`, `erc7828` and `erc7846`. They can break in any release.

None of them touches the browser when imported.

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

Use these instead of `wagmi`'s `reconnect` and `disconnect`. In React, use the hooks of `@cropskit/react`, which call these for you, and set up `wagmi` as its guide says.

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

## Pair with a phone

`@cropskit/walletconnect` is a ready-made Pairing Transport. To support another protocol, write a `PairingTransport` and pass it to `pairingConnector`, which makes it a `wagmi` connector.

```ts
import { encodeQr, pairingConnector, renderQrSvg } from "@cropskit/core/pairing";
import type { EIP1193Provider } from "viem";

declare function openRelay(signal: AbortSignal): Promise<{
  uri: string;
  approval: Promise<EIP1193Provider>;
}>;

export const phone = pairingConnector({
  name: "Phone",
  transport: {
    id: "my-relay",
    async connect({ onUri, signal }) {
      const { uri, approval } = await openRelay(signal);
      onUri(uri);
      return approval;
    },
  },
});

export const pairingCode = (uri: string): string => renderQrSvg(encodeQr(uri));
```

- The URI reaches the app as a `display_uri` message of the connector. A pending `ConnectAttempt` holds it in `uri` once you send a `uri` event; `useConnectFlow` in `@cropskit/react` does that.
- `disconnect()` on the connector calls off a pairing that nobody has answered.
- `renderQrSvg` returns black on white with a 4-module border. Do not recolor or invert it.
- To pass the Conformance Suite, implement `restore` and `disconnect` too.
- Add `warm` if the transport has an SDK to download. `warmUp(connector)` calls it, which pickers do when the user points at or focuses the wallet's button.

## Bridge a vendor's login

Privy, Dynamic, thirdweb, Para, Safe and Base Account have ready-made packages. For another vendor, write a `WalletSession` and pass it to `sessionConnector`, which makes it a `wagmi` connector.

```ts
import { sessionConnector, type WalletSession } from "@cropskit/core/session";

declare const session: WalletSession;

export const vendor = sessionConnector({ id: "vendor", name: "Vendor", session });
```

- `restore` must never open UI. After `restoreTimeoutMs` (3 seconds) the user counts as logged out.
- `login` rejects with an `AbortError` when the user closes the vendor's window.
- `logout` runs on every disconnect. Resolve it only once the vendor agrees that the user is out.
- `subscribe` reports logins and logouts from the vendor's own UI. Do not report the state it starts with.
- If the vendor has a `viem` client and no EIP-1193 provider, use `viemClientToEip1193(client)`.
- Run `runAdapterConformanceSuite` from `@cropskit/testing/conformance` on the result.

## Batches and sign-in

- `sendAtomicCalls` never splits a batch up. Without support it rejects with `E_ATOMIC_UNSUPPORTED`.
- Visitors can read a paymaster's `url`. Point it at your own server, and keep the API key there.
- `verifySiwePayload(clients, { message, signature, domain, nonce })` checks a sign-in on the server. Pass one `viem` client for each chain, your own host as `domain`, and the nonce you stored, which you delete first.
- `betterAuthSiweAdapter(authClient)` needs Better Auth 1.7 or later. Call `verifySiwePayload` in the `verifyMessage` of its `siwe` plugin.

## Errors

`normalizeError(error)` turns anything thrown by a wallet, `viem` or `wagmi` into a `CropsKitError`. Branch on `code`, show `message`, and follow `remediation`. Every code is listed in [docs/errors.md](docs/errors.md).

## Test without a browser extension

Use `mockWallet()` and the Hostile Wallets from `@cropskit/testing` rather than writing a fake wallet.
