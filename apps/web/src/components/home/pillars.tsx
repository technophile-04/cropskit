import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CopyCommand } from "@/components/brand/copy-command";
import { Glyph } from "@/components/brand/glyph";
import { addUiCommand } from "@/lib/shared";

export function Pillars(): ReactNode {
  return (
    <section className="seam pillars" aria-label="UI and reliability">
      <article>
        <Themes />
        <h2>Customizable UI you can own</h2>
        <p>
          <code>{"<ConnectButton />"}</code> picks up the shadcn/ui tokens your app already has. In
          a project with a <code>components.json</code>, the command below copies its source into
          your repo. To build a dialog of your own, start from{" "}
          <Link to="/docs/$" params={{ _splat: "reference/react" }} hash="useConnectDialog">
            <code>useConnectDialog</code>
          </Link>
          .
        </p>
        <div className="mt-6 grid">
          <CopyCommand command={addUiCommand} />
        </div>
      </article>
      <article>
        <Store />
        <h2>Reliable on wagmi v3 by default</h2>
        <ul>
          <li>
            <strong>One store.</strong> Extensions, phone pairing and auth SDKs are all{" "}
            <code>wagmi</code> connectors, so your header and forms never disagree.
          </li>
          <li>
            <strong>No duplicates.</strong> An{" "}
            <a href="https://eips.ethereum.org/EIPS/eip-6963">EIP-6963</a> extension that announces
            itself twice is listed once.
          </li>
          <li>
            <strong>Reloads that finish.</strong> Only the{" "}
            <span className="whitespace-nowrap">last-used</span> wallet reconnects, and it has
            3&nbsp;seconds to answer.
          </li>
          <li>
            <strong>No requests before Connect.</strong> On a first visit, cropskit stays off the
            network and sends no telemetry.
          </li>
        </ul>
      </article>
    </section>
  );
}

/** `home.css` has the same values, because a strict CSP refuses a `style` attribute. */
const themes = [
  { look: "violet", primary: "#5549e9", radius: "0.5rem" },
  { look: "jade", primary: "#096450", radius: "2rem" },
  { look: "rust", primary: "#c2410c", radius: "0rem" },
] as const;

function Themes(): ReactNode {
  return (
    <ul className="pillar-figure pillar-themes" aria-label="One button in three shadcn/ui themes">
      {themes.map(({ look, primary, radius }) => (
        <li key={look} data-look={look}>
          <code>
            <span>--primary: {primary};</span>
            <span>--radius: {radius};</span>
          </code>
          <span className="pillar-themes-button">
            <Glyph name="wallet" className="size-4.5" />
            Connect wallet
          </span>
        </li>
      ))}
    </ul>
  );
}

const sources = ["Extension", "Phone", "Auth SDK"] as const;
const readers = ["Header", "Deposit form"] as const;

function Store(): ReactNode {
  return (
    <div
      className="pillar-figure pillar-store"
      role="img"
      aria-label="An extension, a phone and an auth SDK all connect through one wagmi store, and the header and the deposit form read the same account from it."
    >
      <div className="pillar-store-side">
        {sources.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <Wires d="M0 16.67H50V50H100M0 50H100M0 83.33H50V50" />
      <strong>wagmi</strong>
      <Wires d="M0 50H50V25H100M50 50V75H100" />
      <div className="pillar-store-side">
        {readers.map((name) => (
          <span key={name}>
            {name}
            <code>0xd8dA…6045</code>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Lines that stretch with the room between two columns, on a grid of 100 by 100. */
function Wires({ d }: { d: string }): ReactNode {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
