import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { Glyph } from "@/components/brand/glyph";
import { Logo, type LogoId } from "@/components/brand/logos";

type Feature = { glyph: ComponentProps<typeof Glyph>["name"]; title: string; text: string };

const features: readonly Feature[] = [
  {
    glyph: "types",
    title: "TypeScript-first",
    text: "Strict types and discriminated Wallet State unions across core, React, and UI.",
  },
  {
    glyph: "standards",
    title: "Ecosystem standards",
    text: "Native EIP-1193, EIP-6963, and EIP-5792 behavior with no proprietary transport wrappers.",
  },
  {
    glyph: "signature",
    title: "Sign-In with Ethereum",
    text: "Built on viem/siwe with EOA, ERC-1271, ERC-6492, and Better Auth verification.",
  },
  {
    glyph: "batch",
    title: "Smart accounts & batching",
    text: "Per-chain capability probing for atomic call batches, paymasters, and EIP-7702.",
  },
  {
    glyph: "chains",
    title: "Custom chains",
    text: "Register any L2, appchain, or local Anvil/Hardhat node through standard viem chains.",
  },
  {
    glyph: "license",
    title: "MIT & modular",
    text: "Isolated optional adapters, zero lock-in, and zero bytes for packages you do not install.",
  },
];

export function Features(): ReactNode {
  return (
    <section className="seam" aria-labelledby="features">
      <div className="px-4 pt-16 pb-10 sm:px-8">
        <h2
          id="features"
          className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl"
        >
          Built on solid invariants.
        </h2>
        <p className="mt-3 max-w-[56ch] text-fd-muted-foreground text-pretty">
          Core connection state stays strict beneath replaceable UI and adapters.{" "}
          <Link
            to="/docs/$"
            params={{ _splat: "learn/architecture" }}
            className="font-medium text-fd-foreground underline decoration-fd-border underline-offset-[5px] hover:decoration-fd-foreground"
          >
            Read the architecture →
          </Link>
        </p>
      </div>
      <ul className="grid border-t md:grid-cols-2">
        {features.map(({ glyph, title, text }) => (
          <li
            key={title}
            className="flex gap-4 border-b px-4 py-7 last:border-b-0 sm:px-8 md:odd:border-e md:nth-last-2:border-b-0"
          >
            <Glyph name={glyph} className="mt-0.5 size-6 text-fd-primary" />
            <div>
              <h3 className="font-semibold tracking-[-0.01em]">{title}</h3>
              <p className="mt-1 max-w-[48ch] text-fd-muted-foreground text-pretty">{text}</p>
            </div>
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
      <ul className="adapters">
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
