# @cropskit/react

Headless React hooks for cropskit.

The hooks read the connection from `wagmi` and add no provider, styles or store.

## Install

```sh
npm install @cropskit/react @cropskit/core wagmi viem @tanstack/react-query
```

## Usage

```tsx
import { useConnectFlow, useDisconnectWallet, useWallet, useWallets } from "@cropskit/react";

export function Wallet() {
  const wallet = useWallet();
  const wallets = useWallets();
  const { attempt, connect, cancel } = useConnectFlow();
  const disconnect = useDisconnectWallet();

  if (wallet.status === "loading") return <p>Loading</p>;
  if (wallet.status !== "disconnected")
    return <button onClick={() => void disconnect()}>{wallet.address}</button>;
  if (attempt.status === "pending") return <button onClick={cancel}>Cancel</button>;
  return wallets.map(({ connector }) => (
    <button key={connector.uid} onClick={() => connect(connector)}>
      {connector.name}
    </button>
  ));
}
```

The [framework quick starts](https://cropskit.vercel.app/docs#start) set up the providers around it. Every app needs `reconnectOnMount={false}` on `WagmiProvider`, because `useWallet` restores the last-used Wallet itself, and `ssr: true` in the config, because `wagmi` otherwise drops the connected Wallet when `WagmiProvider` renders again.

## Documentation

- [`@cropskit/react` reference](https://cropskit.vercel.app/docs/reference/react)
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE).
