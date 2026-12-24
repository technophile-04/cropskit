import { disconnectWallet } from "@cropskit/core";
import { useCallback } from "react";
import { useConfig } from "wagmi";

/**
 * Returns a function that disconnects the user completely, however many wallets are connected. It
 * never rejects: wallets that failed to log out are listed in `failures`.
 */
export function useDisconnectWallet(): () => ReturnType<typeof disconnectWallet> {
  const config = useConfig();
  return useCallback(() => disconnectWallet(config), [config]);
}
