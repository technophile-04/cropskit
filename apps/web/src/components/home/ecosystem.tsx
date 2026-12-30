import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { Glyph } from "@/components/brand/glyph";
import type { LogoId } from "@/components/brand/logo-paths";
import { Logo } from "@/components/brand/logos";

type Standard = {
  id: `EIP-${number}` | `ERC-${number}`;
  name: string;
  glyph: ComponentProps<typeof Glyph>["name"];
};

const standards: readonly Standard[] = [
  { id: "EIP-1193", name: "Provider interface", glyph: "chains" },
  { id: "EIP-6963", name: "Wallet discovery", glyph: "standards" },
  { id: "EIP-5792", name: "Batched calls", glyph: "batch" },
  { id: "ERC-7677", name: "Gas sponsorship", glyph: "gas" },
  { id: "EIP-7702", name: "Account delegation", glyph: "delegation" },
  { id: "ERC-4361", name: "Sign-In with Ethereum", glyph: "signature" },
];

export function Standards(): ReactNode {
  return (
    <section className="seam" aria-labelledby="standards">
      <div className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2 px-4 py-7 sm:px-8">
        <h2 id="standards" className="text-xl font-semibold tracking-[-0.02em]">
          Built on open Ethereum standards.
        </h2>
        <p className="home-links">
          <Link to="/docs/$" params={{ _splat: "learn/architecture" }}>
            Architecture
          </Link>
          <Link to="/docs/$" params={{ _splat: "learn/capabilities-and-siwe" }}>
            Capabilities and sign-in
          </Link>
        </p>
      </div>
      <ul className="ruled border-t">
        {standards.map(({ id, name, glyph }) => (
          <li key={id} className="group">
            <a
              href={`https://eips.ethereum.org/EIPS/eip-${id.slice(4)}`}
              className="flex h-full flex-col gap-1 px-4 py-5 transition-colors hover:bg-fd-muted sm:px-5 lg:group-first:ps-8"
            >
              <Glyph name={glyph} className="mb-2 size-5 text-fd-primary" />
              <span className="font-mono text-sm font-medium">{id}</span>
              <span className="text-sm text-fd-muted-foreground text-pretty">{name}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const adapters: readonly { logo: LogoId; page: string }[] = [
  { logo: "privy", page: "reference/privy" },
  { logo: "dynamic", page: "reference/dynamic" },
  { logo: "thirdweb", page: "reference/thirdweb" },
  { logo: "para", page: "reference/para" },
  { logo: "safe", page: "reference/safe" },
  { logo: "baseAccount", page: "reference/base-account" },
];

export function Ecosystem(): ReactNode {
  return (
    <section className="seam" aria-label="Adapters">
      <ul className="ruled">
        {adapters.map(({ logo, page }) => (
          <li key={logo}>
            <Link
              to="/docs/$"
              params={{ _splat: page }}
              className="flex min-h-20 items-center justify-center gap-2.5 px-3 font-medium text-fd-muted-foreground transition-colors hover:bg-fd-muted hover:text-fd-foreground"
            >
              <Logo id={logo} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
