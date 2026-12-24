import { type Address, type Client, hashMessage, isHex } from "viem";
import { verifyHash } from "viem/actions";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";

export type VerifySiweParameters = {
  /** What the browser sent. Nothing in it is trusted. */
  message: string;
  signature: string;
  /**
   * The host this server answers to, such as `app.example` or `localhost:3000`. It has to equal the
   * message's domain, or a signature that another website asked for would work here. Take it from
   * your settings, or from the `Host` header if your proxy sets that itself.
   */
  domain: string;
  /**
   * The nonce that the server kept for this browser. Forget it before you call this, so that no
   * signature works twice.
   */
  nonce: string | undefined;
  /** Defaults to now. */
  time?: Date;
};

/** Why a sign-in was refused. For the server's logs: the browser only needs to know that it was. */
export type SiweRefusal =
  /** Not an ERC-4361 message, or not a signature. */
  | "malformed"
  | "wrong-domain"
  | "wrong-nonce"
  /** Signed on a chain that none of the clients is for. */
  | "wrong-chain"
  /** Expired, or not valid yet. */
  | "outside-validity"
  /** Also when the node cannot be reached to check the signature of a smart account. */
  | "bad-signature";

export type SiweVerification =
  | { valid: true; address: Address; chainId: number }
  | { valid: false; reason: SiweRefusal };

const refuse = (reason: SiweRefusal): SiweVerification => ({ valid: false, reason });

/**
 * Checks a sign-in on the server: that it was meant for this website, answers this nonce, is valid
 * now, and was signed by the account it names. Use the `address` it returns, never one that the
 * browser sent along.
 *
 * It knows EOAs, deployed smart accounts (ERC-1271) and ones not deployed yet (ERC-6492). Only the
 * smart ones make a request. That goes to the chain that the message names, because on another chain
 * the same address can belong to someone else. So pass one client for each chain of your app.
 */
export async function verifySiwePayload(
  clients: readonly Client[],
  { message, signature, domain, nonce, time }: VerifySiweParameters,
): Promise<SiweVerification> {
  if (typeof message !== "string" || !isHex(signature)) return refuse("malformed");
  const { address, chainId, ...fields } = parseSiweMessage(message);
  // `viem` also returns the first half of a message that has no second one.
  if (!address || !chainId || !fields.version || !fields.uri) return refuse("malformed");
  if (fields.domain !== domain) return refuse("wrong-domain");
  if (fields.nonce !== nonce) return refuse("wrong-nonce");
  const client = clients.find(({ chain }) => chain?.id === chainId);
  if (!client) return refuse("wrong-chain");

  const { expirationTime: _, notBefore: __, ...timeless } = fields;
  if (!validateSiweMessage({ message: { address, chainId, ...timeless } }))
    return refuse("malformed");
  if (!validateSiweMessage({ message: { address, chainId, ...fields }, ...(time && { time }) }))
    return refuse("outside-validity");

  const isSigned = await verifyHash(client, {
    address,
    hash: hashMessage(message),
    signature,
    // Looks at the signature itself first, which settles it for an EOA.
    mode: "eoa",
  });
  return isSigned ? { valid: true, address, chainId } : refuse("bad-signature");
}
