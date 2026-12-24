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

/** What an address is called. Not every one has a name, and not every name a picture. */
type Named = { name: string | undefined; avatar: string | undefined };

/** `typing` is neither a name nor an address, or not yet. `failed` is a lookup without an answer. */
export type Recipient =
  | ({ status: "found"; address: Address } & Named)
  | { status: "empty" | "typing" | "looking" | "missing" | "failed" };
export type RecipientStatus = Recipient["status"];

/** Looks a recipient up both ways. A name for an address counts only if it points back at it. */
export function useRecipient(value: string): Recipient {
  const typed = value.trim();
  const isAsked = useSettled(typed) === typed;
  const named = useNamed(isAddress(typed) ? typed : undefined);
  const byName = useNamedAddress(isAsked ? nameIn(typed) : undefined);
  if (typed === "") return { status: "empty" };
  if (isAddress(typed)) return { status: "found", address: typed, ...named };
  return nameIn(typed) === undefined ? { status: "typing" } : byName;
}

/** The address that a name belongs to. */
function useNamedAddress(name: string | undefined): Recipient {
  const {
    data: address,
    isSuccess,
    isError,
  } = useEnsAddress({ name, chainId: mainnet.id, query: { enabled: name !== undefined } });
  const avatar = useAvatar(address ? name : undefined);
  if (address) return { status: "found", address, name, avatar };
  if (isError) return { status: "failed" };
  return { status: isSuccess ? "missing" : "looking" };
}

/** The name that an address goes by, which anyone can claim until the name agrees. */
export function useNamed(address: Address | undefined): Named {
  const { data: claimed } = useEnsName({
    address,
    chainId: mainnet.id,
    query: { enabled: address !== undefined },
  });
  const owner = useNamedAddress(claimed ?? undefined);
  return owner.status === "found" && owner.address.toLowerCase() === address?.toLowerCase()
    ? { name: owner.name, avatar: owner.avatar }
    : { name: undefined, avatar: undefined };
}

function useAvatar(name: string | undefined): string | undefined {
  const { data } = useEnsAvatar({
    name,
    chainId: mainnet.id,
    query: { enabled: name !== undefined },
  });
  return data ?? undefined;
}
