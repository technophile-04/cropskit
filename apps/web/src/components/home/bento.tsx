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
    title: "Zero setup ceremony",
    text: (
      <>
        Drop in <code>{"<ConnectButton />"}</code> alongside your wagmi config. No extra providers
        or wrapper layers.
      </>
    ),
    illustration: <MinimalSetupIllustration />,
  },
  {
    title: "Own every pixel",
    text: "Restyle with presets, or copy the components straight into your repo with shadcn.",
    illustration: <OwnableUiIllustration />,
  },
  {
    title: "Every wallet, cleanly discovered",
    text: (
      <>
        Browser extensions, mobile pairing, and sign-in SDKs share one list — no{" "}
        <code>window.ethereum</code> collisions.
      </>
    ),
    illustration: <DiscoveryIllustration />,
  },
  {
    title: "Built for local chains & agents",
    text: (
      <>
        Test against Anvil or Hardhat with <code>devWallet</code> and <code>cropskit dev</code>,
        plus <code>AGENTS.md</code> in every package.
      </>
    ),
    illustration: <DevLoopIllustration />,
  },
  {
    title: "Quiet until you click",
    text: "Zero network calls, relays, or telemetry on page load. Everything stays idle until a user connects.",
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
