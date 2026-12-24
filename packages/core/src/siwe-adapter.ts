import type { Address, Hex } from "viem";

/** Who is signing in. */
export type SiweRequest = {
  address: Address;
  chainId: number;
  /** Aborts when the user cancels, or changes account or chain. */
  signal: AbortSignal;
};

/** An ERC-4361 message and its signature. */
export type SiwePayload = { message: string; signature: Hex };

/**
 * How the browser reaches the server that keeps the sign-in. Whatever a method rejects with ends up
 * as the `cause` of an `E_SIGN_IN_FAILED`.
 */
export type SiweAdapter = {
  /**
   * Gets a new nonce, of at least 8 letters and digits. The server has to remember it and accept it
   * once. `address` is missing when the user connects and signs in at once (ERC-7846).
   */
  getNonce: (request: Omit<SiweRequest, "address"> & { address?: Address }) => Promise<string>;
  /** Has the server check the signature and start a session. Resolves to whether it did. */
  verify: (request: SiweRequest & SiwePayload) => Promise<boolean>;
  /** Ends the session. Also called when the user disconnects or changes account. */
  signOut?: () => Promise<unknown>;
  /**
   * Says whose session the server has, if any, so that a reload does not sign the user out. Name the
   * owner also when it is not `address`, because that is how their session gets ended.
   */
  getSession?: (request: SiweRequest) => Promise<{ address: string } | null>;
};
