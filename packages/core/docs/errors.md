# cropskit errors

<!-- Generated from packages/core/src/errors.ts by tests/guardrails/error-docs.test.ts. -->

Everything cropskit throws or reports is a `CropsKitError` with one of the codes below. Pass errors from `wagmi`, `viem` or a wallet through `normalizeError` to get one.

## E_USER_REJECTED

The request was declined or cancelled.

**What to do:** Nothing is broken. Let the user try again when they are ready.

## E_WALLET_LOCKED

The wallet is locked or already has a request open.

**What to do:** Ask the user to open their wallet, unlock it, and finish or dismiss the open request.

## E_CONNECT_TIMEOUT

The wallet did not answer in time.

**What to do:** Ask the user to check their wallet for a prompt, then try again.

## E_RECONNECT_TIMEOUT

The last-used wallet did not respond while its session was being restored.

**What to do:** Offer a normal connect. If it keeps happening, ask the user to restart the wallet extension, or raise `deadlineMs`.

## E_UNSUPPORTED_CHAIN

The wallet or the app does not support the requested chain.

**What to do:** Switch to a chain in your `wagmi` config, or add this one to `chains` and `transports`.

## E_CONNECTOR_NOT_FOUND

That wallet is not in this app's `wagmi` config.

**What to do:** Add its connector to `connectors` in `createConfig`, or check that the extension is installed and enabled.

## E_PROVIDER_UNAVAILABLE

The wallet is not installed, or has lost its connection.

**What to do:** Ask the user to install, enable or restart the wallet, then reload the page.

## E_PAIRING_EXPIRED

The pairing code expired before a wallet used it.

**What to do:** Start a new connection attempt to get a fresh code.

## E_PAIRING_CANCELLED

Pairing was called off before a wallet connected.

**What to do:** Start a new connection attempt and approve it in the mobile wallet.

## E_PAIRING_DOMAIN_NOT_ALLOWED

The pairing relay refused this website's address.

**What to do:** Add this page's exact origin, such as `https://app.example.com` or `http://localhost:3000`, to the allowed domains of your WalletConnect project at https://dashboard.reown.com, then reload.

## E_PAIRING_PROJECT_INVALID

The pairing relay does not know this app's project id.

**What to do:** Copy the `projectId` again from https://dashboard.reown.com, and check that the environment variable holding it is set in this build.

## E_PAIRING_RELAY_UNREACHABLE

The pairing relay could not be reached.

**What to do:** Check the internet connection, VPN, firewall and ad blocker. If the app sets a Content Security Policy, allow `wss://relay.walletconnect.org` in `connect-src`. If only this website fails, check the project's allowed domains.

## E_SESSION_EXPIRED

The session with the wallet has ended.

**What to do:** Disconnect, then connect again to start a new session.

## E_STORAGE_UNAVAILABLE

The browser could not save or read the wallet session.

**What to do:** Ask the user to free up storage or clear this website's data, close its other tabs, leave private browsing, then reload.

## E_SESSION_RESTORE_FAILED

The previous wallet session could not be restored.

**What to do:** Ask the user to connect again. The `cause` holds the wallet's own error.

## E_DISCONNECT_FAILED

The wallet did not confirm that it disconnected.

**What to do:** The app is disconnected and will not restore this session. To revoke access too, remove the site inside the wallet.

## E_METHOD_UNSUPPORTED

The wallet does not support this request.

**What to do:** Hide the feature for this wallet, or do it in a way that every wallet supports.

## E_ATOMIC_UNSUPPORTED

The wallet cannot run these calls as one all-or-nothing batch on this chain.

**What to do:** Ask the user for another wallet. Send the calls one by one only if it is safe for the later ones to fail.

## E_UPGRADE_REJECTED

The user declined the account upgrade that batching needs.

**What to do:** Explain what the upgrade is for, then let the user try again.

## E_SIGN_IN_FAILED

The app's server did not complete the sign-in or sign-out.

**What to do:** Let the user try again. If it keeps failing, check that the server expects this page's host and a nonce it issued itself. The `cause` holds its answer.

## E_INTERNAL

Something unexpected went wrong.

**What to do:** Inspect `cause` for the original error. If cropskit caused it, open an issue.
