import type { WalletState } from "@cropskit/core";
import type { ReactNode } from "react";
import { useEnsAddress, useEnsAvatar, useEnsName } from "wagmi";
import { Blockie } from "./blockie.tsx";
import { Picture } from "./icon.tsx";

export type IdentityOptions = {
  /** A name you already looked up. It is shown as it is, so check that it belongs to the address. */
  ensName?: string | undefined;
  /** An image you already looked up. */
  ensAvatar?: string | undefined;
  /** Looks the name and avatar up through your `wagmi` transport for Ethereum. Off by default. */
  resolveEns?: boolean | undefined;
};

export type Identity = { name: string | undefined; avatar: string | undefined };

const MAINNET = 1;

/** Who the wallet belongs to. A name counts only if it points back at the address, as anyone can claim one. */
export function useIdentity(wallet: WalletState, options: IdentityOptions): Identity {
  const address = "address" in wallet ? wallet.address : undefined;
  const { ensName, ensAvatar, resolveEns = false } = options;
  const isWanted = resolveEns && address !== undefined && ensName === undefined;
  const { data: claimed } = useEnsName({ address, chainId: MAINNET, query: { enabled: isWanted } });
  const { data: owner } = useEnsAddress({
    name: claimed ?? undefined,
    chainId: MAINNET,
    query: { enabled: isWanted && Boolean(claimed) },
  });
  const isProven = isWanted && Boolean(owner) && owner?.toLowerCase() === address.toLowerCase();
  const name = ensName ?? (isProven ? (claimed ?? undefined) : undefined);
  const { data: avatar } = useEnsAvatar({
    name,
    chainId: MAINNET,
    query: { enabled: resolveEns && name !== undefined && ensAvatar === undefined },
  });
  return { name, avatar: ensAvatar ?? avatar ?? undefined };
}

/** The ends of an address, which people compare. */
export const shorten = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

export function Avatar({ address, src }: { address: string; src: string | undefined }): ReactNode {
  return (
    <span data-slot="avatar" aria-hidden="true">
      <Picture src={src}>
        <Blockie address={address} />
      </Picture>
    </span>
  );
}
