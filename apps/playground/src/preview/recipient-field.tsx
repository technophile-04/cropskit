import { Blockie } from "@cropskit/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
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

type Recipient = {
  address: Address | undefined;
  name: string | undefined;
  avatar: string | undefined;
  status: "empty" | "typing" | "looking" | "found" | "missing";
};

/** Looks a recipient up both ways. A name for an address counts only if it points back at it. */
function useRecipient(value: string): Recipient {
  const typed = value.trim();
  const text = useSettled(typed);
  const typedAddress = isAddress(typed) ? typed : undefined;
  const typedName = nameIn(text);
  const chainId = mainnet.id;
  const { data: claimed } = useEnsName({
    address: typedAddress,
    chainId,
    query: { enabled: typedAddress !== undefined },
  });
  const name = typedAddress ? (claimed ?? undefined) : typedName;
  const { data: owner, isFetching } = useEnsAddress({
    name,
    chainId,
    query: { enabled: name !== undefined },
  });
  const isProven =
    typedAddress === undefined || owner?.toLowerCase() === typedAddress.toLowerCase();
  const shownName = isProven ? name : undefined;
  const { data: avatar } = useEnsAvatar({
    name: shownName,
    chainId,
    query: { enabled: shownName !== undefined && Boolean(owner) },
  });
  if (typed === "") return { ...NOBODY, status: "empty" };
  if (typedAddress)
    return {
      address: typedAddress,
      name: shownName,
      avatar: avatar ?? undefined,
      status: "found",
    };
  if (typed !== text || (isFetching && !owner)) return { ...NOBODY, status: "looking" };
  if (typedName === undefined) return { ...NOBODY, status: "typing" };
  return owner
    ? { address: owner, name: typedName, avatar: avatar ?? undefined, status: "found" }
    : { ...NOBODY, status: "missing" };
}
const NOBODY = { address: undefined, name: undefined, avatar: undefined };

const shorten = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

function describe({ status, address, name }: Recipient): string {
  if (status === "found") return name && address ? `${name} is ${address}` : "Valid address";
  if (status === "missing") return "No address has this name.";
  return status === "looking" ? "Looking up the name…" : "An ENS name or an address";
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** What the "Me" button fills in. Without an account there is no such button. */
  me: string | undefined;
};

/** Takes a name or an address, and shows the other one next to it. */
export function RecipientField({ value, onChange, me }: Props): ReactNode {
  const id = useId();
  const recipient = useRecipient(value);
  const { status, address, name, avatar } = recipient;
  const isHex = value.trim().startsWith("0x");
  /** Whichever of the two the user did not type. */
  const other = isHex ? name : address && shorten(address);
  return (
    <div className="field">
      <div className="field-head">
        <label htmlFor={id}>Recipient</label>
        {me !== undefined && (
          <button type="button" className="chip" onClick={() => onChange(me)}>
            Me
          </button>
        )}
      </div>
      <div className="input" data-status={status}>
        <span className="face" aria-hidden="true">
          {avatar ? (
            <img src={avatar} alt="" />
          ) : address ? (
            <Blockie address={address} />
          ) : (
            <svg viewBox="0 0 24 24">
              <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" />
            </svg>
          )}
        </span>
        <input
          id={id}
          name="recipient"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="atg.eth or 0x…"
          aria-describedby={`${id}-status`}
          aria-invalid={status === "missing"}
          data-hex={isHex}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {status === "found" && (
          <span key={other} className="pill" data-hex={!isHex}>
            {other}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        )}
      </div>
      <p id={`${id}-status`} role="status" data-visible={status === "missing"}>
        {describe(recipient)}
      </p>
    </div>
  );
}
