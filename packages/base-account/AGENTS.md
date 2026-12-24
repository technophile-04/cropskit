# @cropskit/base-account

Uses Base Account, the passkey wallet from Base, as a `wagmi` wallet.

```sh
pnpm add @cropskit/base-account @cropskit/core @base-org/account
```

```ts
import { baseAccountWallet } from "@cropskit/base-account";
import { createConfig, http } from "wagmi";
import { base, mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [base, mainnet],
  connectors: [baseAccountWallet({ appName: "My app" })],
  ssr: true,
  transports: { [base.id]: http(), [mainnet.id]: http() },
});
```

- `appName` and `appLogoUrl` are shown in Base Account's window.
- `preference`, `paymasterUrls` and `subAccounts` are passed on to `createBaseAccountSDK`.
- The SDK's telemetry is always off. `preference` cannot turn it on.
- Do not send `Cross-Origin-Opener-Policy: same-origin`. Base Account's window cannot answer the page then.

## Sign in while connecting

Ask for the `signInWithEthereum` capability to have the user connect and sign in within one window. Verify `message` and `signature` on your server. `wagmi` does not know `capabilities`, so pass it in a variable. The request format is a draft (ERC-7846), so its type is in `/experimental` and can change in any release.

```ts
import type { ConnectCapabilities } from "@cropskit/base-account/experimental";
import type { Config, Connector } from "wagmi";
import { connect } from "wagmi/actions";

export async function signIn(config: Config, connector: Connector, nonce: string) {
  const capabilities: ConnectCapabilities = { signInWithEthereum: { nonce, chainId: "0x2105" } };
  const options = { connector, capabilities, withCapabilities: true };
  const { accounts } = await connect(config, options);
  return accounts[0];
}
```

## What it does

- It loads the SDK when the user connects, or comes back while connected. Other visitors make no request.
- Closing the window is `E_USER_REJECTED`. Disconnecting ends the session in Base Account too.
- The connector's id is `baseAccount`.

## License

This package is MIT. The mark is Base's; see `THIRD-PARTY-NOTICES.md`.
