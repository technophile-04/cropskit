/**
 * Connecting with capabilities, ERC-7846. It is a draft: this entry point can change or go away in
 * any release.
 */

/** What a site can ask for together with the connection, by capability name. */
export type ConnectCapabilities = {
  /** Has the user sign in with Ethereum (ERC-4361) in the same window. */
  signInWithEthereum?: { nonce: string; chainId: `0x${string}`; [field: string]: unknown };
  [capability: string]: unknown;
};
