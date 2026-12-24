import type { CropsKitError, WalletState } from "@cropskit/core";
import {
  type AtomicStatus,
  type Capabilities,
  type CapabilityScope,
  getAtomicStatus,
  getMergedCapabilities,
  hasPaymasterService,
} from "@cropskit/core/capabilities";
import { useQuery } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { useWallet } from "./use-wallet.ts";

/** What the connected wallet can do on one chain. */
export type CapabilitiesState =
  | { status: "disconnected" }
  /** Waiting for the wallet to say. */
  | { status: "loading" }
  | { status: "failed"; error: CropsKitError }
  | {
      status: "ready";
      atomic: AtomicStatus;
      /** The app can pay for gas through an ERC-7677 paymaster. */
      hasPaymaster: boolean;
      /** Everything the wallet reported, including what this library does not know. */
      capabilities: Capabilities;
    };

/** The start of every query key here, so that a batch can refresh them all. */
export const QUERIES = "cropskit";

type Asked = { status: WalletState["status"]; scope: Required<CapabilityScope> | undefined };

/** The connected account, and the chain the app asks about. */
export function useScope(chainId?: number): Asked {
  const wallet = useWallet();
  if (!("address" in wallet)) return { status: wallet.status, scope: undefined };
  const { address, connector } = wallet;
  const current = wallet.status === "connected" ? wallet.chain.id : wallet.chainId;
  const scope = { account: address, chainId: chainId ?? current, connector };
  return { status: wallet.status, scope };
}

/**
 * Asks the connected wallet what it can do on a chain, by default the one it is on. It asks again
 * after a change of account, chain or wallet, and never shows an answer that was about another one.
 */
export function useCapabilities({ chainId }: { chainId?: number } = {}): CapabilitiesState {
  const config = useConfig();
  const { status, scope } = useScope(chainId);
  const { data, error } = useQuery<Capabilities, CropsKitError>({
    queryKey: [QUERIES, "capabilities", scope?.connector.uid, scope?.account, scope?.chainId],
    queryFn: () => getMergedCapabilities(config, scope),
    enabled: scope !== undefined,
    // Asking a wallet again does not change its mind.
    retry: false,
  });
  if (status === "loading" || status === "disconnected") return { status };
  if (data)
    return {
      status: "ready",
      atomic: getAtomicStatus(data),
      hasPaymaster: hasPaymasterService(data),
      capabilities: data,
    };
  return error ? { status: "failed", error } : { status: "loading" };
}
