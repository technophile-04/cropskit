import { useEffect, useState } from "react";
import { type Address, isAddress } from "viem";
import { normalize } from "viem/ens";
import { useEnsAddress, useEnsAvatar, useEnsName } from "wagmi";
import { mainnet } from "wagmi/chains";

/** The name in `text`, written the one way that ENS hashes, if it can be one. */
function nameIn(text: string): string | undefined {
  if (!/[^.]\.[^.]/.test(text)) return undefined;
  try {
    return normalize(text);
  } catch {
    return undefined;
  }
}

/** What the user typed, once they pause. Every lookup is a request. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** `typing` is neither a name nor an address, or not yet. `failed` is a lookup without an answer. */
export type RecipientStatus = "empty" | "typing" | "looking" | "found" | "missing" | "failed";

export type Recipient = {
  address: Address | undefined;
  name: string | undefined;
  avatar: string | undefined;
  status: RecipientStatus;
};
const NOBODY = { address: undefined, name: undefined, avatar: undefined };

/** Looks a recipient up both ways. A name for an address counts only if it points back at it. */
export function useRecipient(value: string): Recipient {
  const typed = value.trim();
  const isAsked = useSettled(typed) === typed;
  const byAddress = useNamed(isAddress(typed) ? typed : undefined);
  const byName = useNamedAddress(isAsked ? nameIn(typed) : undefined);
  if (typed === "") return { ...NOBODY, status: "empty" };
  if (isAddress(typed)) return byAddress;
  return nameIn(typed) === undefined ? { ...NOBODY, status: "typing" } : byName;
}

/** The address that a name belongs to. */
function useNamedAddress(name: string | undefined): Recipient {
  const {
    data: address,
    isSuccess,
    isError,
  } = useEnsAddress({ name, chainId: mainnet.id, query: { enabled: name !== undefined } });
  const avatar = useAvatar(address ? name : undefined);
  if (address) return { address, name, avatar, status: "found" };
  if (isError) return { ...NOBODY, status: "failed" };
  return { ...NOBODY, status: isSuccess ? "missing" : "looking" };
}

/** The name that an address goes by, which anyone can claim until the name agrees. */
function useNamed(address: Address | undefined): Recipient {
  const { data: claimed } = useEnsName({
    address,
    chainId: mainnet.id,
    query: { enabled: address !== undefined },
  });
  const owner = useNamedAddress(claimed ?? undefined);
  const isProven = address !== undefined && owner.address?.toLowerCase() === address.toLowerCase();
  const { name, avatar } = isProven ? owner : NOBODY;
  return { address, name, avatar, status: "found" };
}

function useAvatar(name: string | undefined): string | undefined {
  const { data } = useEnsAvatar({
    name,
    chainId: mainnet.id,
    query: { enabled: name !== undefined },
  });
  return data ?? undefined;
}
