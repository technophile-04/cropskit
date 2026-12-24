import { type ReactNode, useId } from "react";
import { type Address, formatEther } from "viem";
import { useBalance } from "wagmi";
import { mainnet } from "wagmi/chains";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Whose balance to show. Leave it out to not ask for one. */
  owner: Address | undefined;
};

/** An amount of ETH, next to what there is to spend. */
export function AmountField({ value, onChange, owner }: Props): ReactNode {
  const id = useId();
  const { data: balance } = useBalance({
    address: owner,
    chainId: mainnet.id,
    query: { enabled: owner !== undefined },
  });
  const most = balance && formatEther(balance.value);
  return (
    <div className="field">
      <label htmlFor={id}>Amount</label>
      <div className="input">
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
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="unit">ETH</span>
      </div>
      {most !== undefined && owner && (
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
