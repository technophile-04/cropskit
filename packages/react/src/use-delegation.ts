import type { CropsKitError } from "@cropskit/core";
import {
  type AccountDelegation,
  type AtomicStatus,
  getAccountDelegation,
} from "@cropskit/core/capabilities";
import { useQuery } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { QUERIES, useCapabilities, useScope } from "./use-capabilities.ts";

/** What kind of account the connected one is on a chain. */
export type DelegationState =
  | { status: "disconnected" }
  | { status: "loading" }
  | { status: "failed"; error: CropsKitError }
  | {
      status: "ready";
      delegation: AccountDelegation;
      /**
       * `ready` means that the wallet offers to upgrade the account on the first atomic batch. It is
       * `undefined` until the wallet says, and stays that way if it will not.
       */
      atomic: AtomicStatus | undefined;
    };

/**
 * Reads whether the connected account delegated to a contract (EIP-7702) on a chain, by default the
 * one the wallet is on. Each chain has its own answer.
 */
export function useDelegation({ chainId }: { chainId?: number } = {}): DelegationState {
  const config = useConfig();
  const { status, scope } = useScope(chainId);
  const capabilities = useCapabilities(chainId === undefined ? {} : { chainId });
  const { data, error } = useQuery<AccountDelegation, CropsKitError>({
    queryKey: [QUERIES, "delegation", scope?.account, scope?.chainId],
    queryFn: () => {
      if (!scope) throw new Error("There is no account to look up.");
      return getAccountDelegation(config, { address: scope.account, chainId: scope.chainId });
    },
    enabled: scope !== undefined,
  });
  if (status === "loading" || status === "disconnected") return { status };
  if (data) {
    const atomic = capabilities.status === "ready" ? capabilities.atomic : undefined;
    return { status: "ready", delegation: data, atomic };
  }
  return error ? { status: "failed", error } : { status: "loading" };
}
