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
        Drop in <code>{"<ConnectButton />"}</code> with cascade-layered CSS that inherits your
        shadcn/ui tokens. For full control of the markup, copy the source from the shadcn registry
        or build your own dialog with the same <code>useConnectDialog</code> hook.
      </>
    ),
    illustration: <OwnableUiIllustration />,
  },
  {
    title: "Local burner wallet, testing & agent tooling",
    text: (
      <>
        Develop without extension popups using <code>devWallet</code>, a built-in local burner
        wallet. It creates an ephemeral account, auto-approves on Anvil or Hardhat and stays hidden
        when no local chain is configured. Fund or impersonate accounts with{" "}
        <code>cropskit dev</code> and reproduce hangs, locks and rejections with{" "}
        <code>@cropskit/testing</code>. Agents can use <code>cropskit doctor --json</code>, the
        bundled <code>AGENTS.md</code> and{" "}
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
        A second store can put your header and form out of sync, while replacing{" "}
        <code>createConfig</code> to add login can hide extensions. Browser wallets, WalletConnect,
        Privy, Dynamic, thirdweb, Para, Safe and Base Account all use plain connectors in one{" "}
        <code>wagmi</code> store.
      </>
    ),
    illustration: <StoreIllustration />,
  },
  {
    title: "Reloads that don't hang or ghost-reconnect",
    text: (
      <>
        A stalled extension can block reload, and a different wallet can reconnect after logout.
        cropskit deduplicates extensions discovered through{" "}
        <a href="https://eips.ethereum.org/EIPS/eip-6963">EIP-6963</a>. By default, it tries to
        reopen only the last-used Wallet, with a three-second deadline per Wallet. One click clears
        every session.
      </>
    ),
    illustration: <RestoreIllustration />,
  },
  {
    title: "Zero activity before the user clicks",
    text: (
      <>
        A connect button can load hundreds of kilobytes, open relay sockets and send analytics
        before anyone clicks. On a first visit, cropskit makes zero network calls because mobile
        pairing and vendor SDKs wait for user intent.
      </>
    ),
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
              <p className="mt-2 max-w-[50ch] text-fd-muted-foreground text-pretty">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
