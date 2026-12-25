import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Glyph } from "@/components/brand/glyph";
import {
  DevLoopIllustration,
  OwnableUiIllustration,
  QuietWireIllustration,
  RestoreIllustration,
  StoreIllustration,
} from "@/components/illustrations";

type Tile = { title: string; text: ReactNode; illustration: ReactNode };

const tiles: readonly Tile[] = [
  {
    title: "Customizable UI you can own",
    text: (
      <>
        Drop in <code>{"<ConnectButton />"}</code> with shadcn/ui token inheritance, copy the
        component source into your repo, or build custom dialogs on <code>useConnectDialog</code>.
      </>
    ),
    illustration: <OwnableUiIllustration />,
  },
  {
    title: "Burner wallet, testing & agent tooling",
    text: (
      <>
        Skip popups on Anvil or Hardhat with <code>devWallet</code>, a built-in burner wallet. Fund
        accounts via <code>cropskit dev</code>, test hangs and rejections, and give agents{" "}
        <code>AGENTS.md</code> and{" "}
        <Link to="/llms.txt" reloadDocument>
          /llms.txt
        </Link>
        .
      </>
    ),
    illustration: <DevLoopIllustration />,
  },
  {
    title: "No state drift, no broken mixed pickers",
    text: (
      <>
        Browser wallets, mobile pairing and auth use plain <code>wagmi</code> connectors to keep
        your header and forms in sync.
      </>
    ),
    illustration: <StoreIllustration />,
  },
  {
    title: "Reloads that don't hang or ghost-reconnect",
    text: (
      <>
        We deduplicate <a href="https://eips.ethereum.org/EIPS/eip-6963">EIP-6963</a> extensions.
        Only the last-used wallet gets 3s to reopen. Disconnect ends all sessions.
      </>
    ),
    illustration: <RestoreIllustration />,
  },
  {
    title: "Zero activity before the user clicks",
    text: "No requests or telemetry on first load. Mobile pairing and vendor SDKs wait until you click Connect.",
    illustration: <QuietWireIllustration />,
  },
];

function animateInView(node: HTMLDivElement) {
  const observer = new IntersectionObserver(
    ([entry]) => {
      node.toggleAttribute("data-playing", (entry?.intersectionRatio ?? 0) >= 0.4);
    },
    { threshold: 0.4 },
  );
  observer.observe(node);
  return () => observer.disconnect();
}

export function Bento(): ReactNode {
  const [paused, setPaused] = useState(false);
  const action = paused ? "Resume illustrations" : "Pause illustrations";
  return (
    <section className="seam relative" aria-label="What you get">
      <button
        type="button"
        className="absolute top-1 right-1 z-10 grid size-10 place-items-center rounded-md text-fd-muted-foreground hover:bg-fd-muted hover:text-fd-foreground motion-reduce:hidden"
        aria-label={action}
        title={action}
        onClick={() => setPaused(!paused)}
      >
        <Glyph name={paused ? "play" : "pause"} />
      </button>
      <ul className="bento" data-paused={paused}>
        {tiles.map(({ title, text, illustration }) => (
          <li key={title}>
            <div ref={animateInView} className="mx-auto w-full max-w-[27rem]">
              {illustration}
            </div>
            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-balance">{title}</h2>
              <p className="mt-2 max-w-[56ch] text-fd-muted-foreground text-pretty">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
