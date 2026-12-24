import type { ReactNode } from "react";
import type { Chain } from "viem";
import { CHAIN_MARKS } from "./chain-marks.ts";
import { Icon, Picture } from "./icon.tsx";

/** What apps that come from other kits already put on their chains. */
function iconOf(chain: Chain): string | undefined {
  const icon: unknown = Reflect.get(chain, "iconUrl");
  return typeof icon === "string" ? icon : undefined;
}

/** A chain's logo: the app's own, one we know, or its initial. A testnet's is gray. */
export function ChainLogo({ chain }: { chain: Chain }): ReactNode {
  const [ids, ...paths] = CHAIN_MARKS.find(([known]) => known.includes(chain.id)) ?? [];
  return (
    <span data-slot="chain-logo" aria-hidden="true">
      <Picture src={iconOf(chain)}>
        {ids ? (
          <svg
            viewBox="2 2 20 20"
            fillRule="evenodd"
            data-testnet={ids[0] === chain.id ? undefined : ""}
          >
            {paths.map(([fill, d]) => (
              <path key={d} fill={fill} d={d} />
            ))}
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
    <span data-slot="chain-badge" role="img" aria-label={chain?.name ?? "Unsupported network"}>
      {chain ? <ChainLogo chain={chain} /> : <Icon name="alert" />}
    </span>
  );
}
