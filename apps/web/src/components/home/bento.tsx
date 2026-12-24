import type { ReactNode } from "react";
import {
  DevLoopIllustration,
  DiscoveryIllustration,
  MinimalSetupIllustration,
  OwnableUiIllustration,
  QuietWireIllustration,
} from "@/components/illustrations";

type Tile = { title: string; text: ReactNode; illustration: ReactNode };

const tiles: readonly Tile[] = [
  {
    title: "Single state store in wagmi",
    text: (
      <>
        Drop <code>{"<ConnectButton />"}</code> directly inside <code>WagmiProvider</code>. No
        wrapper context, no duplicate state store.
      </>
    ),
    illustration: <MinimalSetupIllustration />,
  },
  {
    title: "Ownable, liquid UI",
    text: (
      <>
        Theme with zero-specificity CSS tokens, build headless over <code>useConnectDialog</code>,
        or copy component source into your repo via shadcn.
      </>
    ),
    illustration: <OwnableUiIllustration />,
  },
  {
    title: "Deduplicated EIP-6963 discovery",
    text: (
      <>
        Browser extensions, mobile relays, and auth adapters share one list—deduplicated by{" "}
        <code>rdns</code> with zero <code>window.ethereum</code> collisions.
      </>
    ),
    illustration: <DiscoveryIllustration />,
  },
  {
    title: "Deterministic local chain & agent loop",
    text: (
      <>
        Auto-approve on Anvil or Hardhat with <code>devWallet</code>, script the node with{" "}
        <code>cropskit dev --json</code>, and verify edge cases with hostile wallets.
      </>
    ),
    illustration: <DevLoopIllustration />,
  },
  {
    title: "Zero pre-intent egress",
    text: "Zero requests, relay sockets, or analytics beacons on page load. WalletConnect and vendor SDKs load only on user intent.",
    illustration: <QuietWireIllustration />,
  },
];

/** Two wide tiles over three narrow ones, with nothing but rules between them. */
export function Bento(): ReactNode {
  return (
    <section className="seam" aria-label="What you get">
      <ul className="bento">
        {tiles.map(({ title, text, illustration }) => (
          <li key={title}>
            <div className="mx-auto w-full max-w-[27rem]">{illustration}</div>
            <div className="mt-auto">
              <h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2>
              <p className="mt-2 max-w-[46ch] text-fd-muted-foreground text-pretty">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
