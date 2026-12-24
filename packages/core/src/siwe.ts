/**
 * Sign-In With Ethereum (ERC-4361), for both ends. On the server, `verifySiwePayload` checks a sign-in.
 * In the browser, a `SiweAdapter` tells `useSiwe` in `@cropskit/react/siwe` how to reach the server.
 */
export { betterAuthSiweAdapter, type BetterAuthSiweClient } from "./better-auth.ts";
export type { SiweAdapter, SiwePayload, SiweRequest } from "./siwe-adapter.ts";
export {
  type SiweRefusal,
  type SiweVerification,
  verifySiwePayload,
  type VerifySiweParameters,
} from "./siwe-verify.ts";
