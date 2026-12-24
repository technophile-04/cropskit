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

The wallet did not answer the connection request in time.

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

## E_SESSION_RESTORE_FAILED

The previous wallet session could not be restored.

**What to do:** Ask the user to connect again. The `cause` holds the wallet's own error.

## E_DISCONNECT_FAILED

The wallet did not confirm that it disconnected.

**What to do:** The app is disconnected and will not restore this session. To revoke access too, remove the site inside the wallet.

## E_INTERNAL

Something unexpected went wrong.

**What to do:** Inspect `cause` for the original error. If cropskit caused it, open an issue.
