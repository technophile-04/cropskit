import { type ReactNode, useId } from "react";
import { formatEther } from "viem";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** What there is to spend, if anyone knows. */
  balance: bigint | undefined;
  /** Why this much cannot be sent, once that is worth saying. */
  problem: string | undefined;
};

/** An amount of ETH, next to what there is to spend. */
export function AmountField({ value, onChange, balance, problem }: Props): ReactNode {
  const id = useId();
  const most = balance === undefined ? undefined : formatEther(balance);
  return (
    <div className="field">
      <label htmlFor={id}>Amount</label>
      <div className="input" data-invalid={problem !== undefined}>
        <span className="face" aria-hidden="true">
          <svg data-coin="" viewBox="2 2 20 20">
            <path fill="#8ffcf3" d="M12 3v6.7l5.6 2.5z" />
            <path fill="#cabcf8" d="m12 3-5.6 9.2L12 9.7z" />
            <path fill="#cba7f5" d="M12 16.5V21l5.6-7.8z" />
            <path fill="#74a0f3" d="M12 21v-4.5l-5.6-3.3z" />
            <path fill="#cba7f5" d="m12 15.5 5.6-3.3L12 9.7z" />
            <path fill="#74a0f3" d="m6.4 12.2 5.6 3.3V9.7z" />
          </svg>
        </span>
        <input
          id={id}
          name="amount"
          autoComplete="off"
          inputMode="decimal"
          placeholder="0"
          aria-describedby={`${id}-problem`}
          aria-invalid={problem !== undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="unit">ETH</span>
      </div>
      <p id={`${id}-problem`} role="status" data-problem={problem !== undefined}>
        {problem}
      </p>
      {most !== undefined && (
        <p className="balance">
          Balance {most} ETH
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => onChange(most)}>
            Max
          </button>
        </p>
      )}
    </div>
  );
}
