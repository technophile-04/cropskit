import type { ReactNode } from "react";
import type { Chain } from "viem";
import { Icon, Picture } from "./icon.tsx";

const ETHEREUM = { color: "#627eea", mark: "m12 3.5-5 8.4 5 3 5-3zM7 13.3l5 7.2 5-7.2-5 3z" };
const BASE = {
  color: "#0052ff",
  mark: "M12 19a7 7 0 1 0-7-7.6h9.3v1.2H5A7 7 0 0 0 12 19z",
};

/** Marks for the networks most apps start with. A testnet has its mainnet's mark, in gray. */
const MARKS: Partial<Record<number, typeof ETHEREUM>> = {
  1: ETHEREUM,
  1337: ETHEREUM,
  31337: ETHEREUM,
  560048: ETHEREUM,
  11155111: ETHEREUM,
  8453: BASE,
  84532: BASE,
};
const MAINNETS = new Set([1, 8453]);

/** What apps that come from other kits already put on their chains. */
function iconOf(chain: Chain): string | undefined {
  const icon: unknown = Reflect.get(chain, "iconUrl");
  return typeof icon === "string" ? icon : undefined;
}

/** A chain's logo: the app's own, one we know, or its initial. */
export function ChainLogo({ chain }: { chain: Chain }): ReactNode {
  const known = MARKS[chain.id];
  return (
    <span data-slot="chain-logo" aria-hidden="true">
      <Picture src={iconOf(chain)}>
        {known ? (
          <svg viewBox="0 0 24 24">
            <path
              fill={MAINNETS.has(chain.id) ? known.color : "#6b7280"}
              d="M0 12a12 12 0 1 1 24 0 12 12 0 0 1-24 0z"
            />
            <path fill="#fff" d={known.mark} />
          </svg>
        ) : (
          chain.name.charAt(0).toUpperCase()
        )}
      </Picture>
    </span>
  );
}

/** Where the wallet is, as a mark alone. Screen readers get the words. */
export function ChainBadge({ chain }: { chain: Chain | undefined }): ReactNode {
  return (
    <span data-slot="chain-badge" role="img" aria-label={chain?.name ?? "Wrong network"}>
      {chain ? <ChainLogo chain={chain} /> : <Icon name="alert" />}
    </span>
  );
}
