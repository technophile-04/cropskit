# @cropskit/dev

A Dev Wallet for `wagmi` v3 on a local Anvil or Hardhat chain. It needs no extension and approves every request by itself, so browsers and scripts can click through an app without a prompt.

```sh
pnpm add @cropskit/dev @cropskit/core
```

```ts
import { devWallet } from "@cropskit/dev";
import { createConfig, http, injected } from "wagmi";
import { foundry } from "wagmi/chains";

export const config = createConfig({
  chains: [foundry],
  connectors: [injected(), devWallet()],
  ssr: true,
  transports: { [foundry.id]: http("http://127.0.0.1:8545") },
});
```

Its connector id is `devWallet`, and its picker group is `dev`. `name` and `icon`, a URL or a data URI, change how the picker shows it. A new account has no ETH: fund it with `cropskit dev fund --address <address>` from `@cropskit/cli`.

## Which account it uses

- `devWallet()` makes a key when the user connects, and never before. It stays in `sessionStorage`, so it survives a reload and a disconnect, and is gone with the tab. `storage: "local"` keeps it in `localStorage`.
- `devWallet({ privateKey })` always uses that key and stores nothing. Take one of the accounts that Anvil and Hardhat print, which are funded. Never use a key that holds real funds, because it ends up in the bundle.
- `devWallet({ impersonateAddress })` sends transactions as any account, without its key. It cannot sign messages, unless the account is one of the node's own.

## Connect without a click

`devWallet({ autoConnect: true })` connects a user who has no session to restore, on 31337 or 1337 and never on a live network. It is off by default.

- It needs `useWallet` or `<CropsKitSession />` from `@cropskit/react` on the page, or a call to `restoreSession` from `@cropskit/core`.
- A reload restores the chain that the user was on, also a live one while `allowLiveNetworks` allows it.
- It leaves alone a user who disconnected it, called `clearDevWallet`, or used another wallet last.
- A deployed app that still lists a local chain would connect its visitors too, so leave that chain out of production.

## The stored key

```ts
import {
  clearDevWallet,
  exportDevPrivateKey,
  getDevPrivateKey,
  setDevPrivateKey,
} from "@cropskit/dev";

const isEmpty = getDevPrivateKey() === undefined; // Reading never makes a key.
if (isEmpty) setDevPrivateKey("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const copied = exportDevPrivateKey(); // Throws if there is none.
clearDevWallet(); // Disconnects, and forgets the account.
console.log(copied);
```

- A connected wallet follows `setDevPrivateKey` and `clearDevWallet` at once. A disconnected one stays disconnected.
- With `storage: "local"`, pass `{ storage: "local" }` to these functions too.

## Chains

- It works on chains 31337 and 1337. Switching to any other fails with `E_UNSUPPORTED_CHAIN`, and the user stays connected.
- In an app without a local chain it stays out of the picker, so it may stay in the config of a production build.
- `allowLiveNetworks: true` lets it work on every chain of the app. Its name, also one of your own, then ends in " (live networks)", and `getDevWalletWarning(connector)` returns what to show. A fork that keeps the chain id of the original needs this too.
- It reaches a chain through the `transports` or the `client` of the `wagmi` config. A `client` counts only once the page has restored the session, as above. Before that, it uses the chain's default RPC.

## Batches

It sends the calls of `wallet_sendCalls` one by one, each after the one before it succeeded, and stops at the first that fails. It reports `atomic: { status: "unsupported" }`, and refuses a batch with `atomicRequired` with code `5760`. To test an app with a wallet that can batch, use `eip5792Wallet` from `@cropskit/testing`.

## Drive the chain

`connectLocalNode(request)` from `@cropskit/dev/local-node` tells Anvil from Hardhat, and calls the methods of the right one: `setBalance`, `impersonate`, `stopImpersonating` and `reset`. In a terminal, use `cropskit dev`.

```ts
import { connectLocalNode } from "@cropskit/dev/local-node";
import { createClient, http, parseEther } from "viem";
import { foundry } from "viem/chains";

export async function fund(address: string): Promise<void> {
  const client = createClient({ chain: foundry, transport: http() });
  const node = await connectLocalNode((request) => client.request(request as never));
  await node.setBalance(address, parseEther("10"));
}
```

To test how an app copes with rejected, locked or hung wallets, use `@cropskit/testing`.
