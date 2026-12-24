import { Blockie } from "@cropskit/ui";
import { type ReactNode, useId } from "react";
import { isAddress } from "viem";
import type { Recipient } from "./use-recipient";

const shorten = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

function describe(recipient: Recipient): string {
  const { status } = recipient;
  if (status === "found")
    return recipient.name ? `${recipient.name} is ${recipient.address}` : "Valid address";
  return status === "looking" ? "Looking up the name…" : "";
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Who `value` turned out to be. */
  recipient: Recipient;
  /** Why nothing can be sent there, once that is worth saying. */
  problem: string | undefined;
};

/** Takes a name or an address, and shows the face and the other one with it, on one line. */
export function AddressInput({ value, onChange, recipient, problem }: Props): ReactNode {
  const id = useId();
  const typed = value.trim();
  const found = recipient.status === "found" ? recipient : undefined;
  const isTypedAddress = isAddress(typed);
  /** Whichever of the two the user did not type. */
  const other = isTypedAddress ? found?.name : found && shorten(found.address);
  return (
    <div className="pg-field">
      <label htmlFor={id}>Recipient</label>
      <div className="pg-input" data-invalid={problem !== undefined}>
        <span className="pg-face" data-looking={recipient.status === "looking"} aria-hidden="true">
          {found?.avatar ? (
            <img src={found.avatar} alt="" />
          ) : (
            (found?.address ?? typed) !== "" && <Blockie address={found?.address ?? typed} />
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
          aria-invalid={problem !== undefined}
          data-hex={typed.startsWith("0x")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {other !== undefined && (
          <span className="pg-badge" data-hex={!isTypedAddress}>
            {other}
          </span>
        )}
      </div>
      <p id={`${id}-status`} role="status" data-problem={problem !== undefined}>
        {problem ?? describe(recipient)}
      </p>
    </div>
  );
}
