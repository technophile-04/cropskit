import { Blockie } from "@cropskit/ui";
import { type ReactNode, useId } from "react";
import { isAddress } from "viem";
import type { Recipient } from "./use-recipient.ts";

const shorten = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

function describe({ status, address, name }: Recipient): string {
  if (status === "found") return name && address ? `${name} is ${address}` : "Valid address";
  return status === "looking" ? "Looking up the name…" : "An ENS name or an address";
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Who `value` turned out to be. */
  recipient: Recipient;
  /** Why nothing can be sent there, once that is worth saying. */
  problem: string | undefined;
  /** What the "Me" button fills in. Without an account there is no such button. */
  me: string | undefined;
};

/** Takes a name or an address, and shows the other one with it. */
export function RecipientField({ value, onChange, recipient, problem, me }: Props): ReactNode {
  const id = useId();
  const { status, address, name, avatar } = recipient;
  const isTypedAddress = isAddress(value.trim());
  /** Whichever of the two the user did not type. */
  const other = isTypedAddress ? name : address && shorten(address);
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
      <div className="input" data-invalid={problem !== undefined} data-long={isTypedAddress}>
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
          aria-invalid={problem !== undefined}
          data-hex={value.trim().startsWith("0x")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {status === "found" && (
          <span key={other} className="pill" data-hex={!isTypedAddress}>
            {other}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        )}
      </div>
      {/* For the eyes, where the field is too short for it. The status says it too. */}
      {isTypedAddress && (
        <p className="typed" aria-hidden="true">
          {address}
        </p>
      )}
      <p id={`${id}-status`} role="status" data-problem={problem !== undefined}>
        {problem ?? describe(recipient)}
      </p>
    </div>
  );
}
