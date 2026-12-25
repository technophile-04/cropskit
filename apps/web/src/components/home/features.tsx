import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { Glyph } from "@/components/brand/glyph";
import type { LogoId } from "@/components/brand/logo-paths";
import { Logo } from "@/components/brand/logos";

type Feature = {
  glyph: ComponentProps<typeof Glyph>["name"];
  title: string;
  standard: `EIP-${number}` | `ERC-${number}`;
  text: string;
};

const features: readonly Feature[] = [
  {
    glyph: "chains",
    title: "Session Connectors",
    standard: "EIP-1193",
    text: "A Session Connector wraps a vendor’s Wallet Session (restore, login, logout and subscribe) as a wagmi Wallet using the Ethereum provider interface.",
  },
  {
    glyph: "standards",
    title: "Browser wallet discovery",
    standard: "EIP-6963",
    text: "Extensions announce their wallets. cropskit groups announcements by reverse-DNS identifier so each extension appears once.",
  },
  {
    glyph: "batch",
    title: "Atomic batches",
    standard: "EIP-5792",
    text: "Check whether a wallet can execute calls together before asking it to batch an approval and a swap.",
  },
  {
    glyph: "gas",
    title: "Gas sponsorship",
    standard: "ERC-7677",
    text: "Check whether the current account and chain support a paymaster service that can sponsor gas.",
  },
  {
    glyph: "delegation",
    title: "Account delegation",
    standard: "EIP-7702",
    text: "Inspect whether an externally owned account delegates execution to smart contract code on the selected chain.",
  },
  {
    glyph: "signature",
    title: "Sign-In with Ethereum",
    standard: "ERC-4361",
    text: "Verify a signed message with viem/siwe to authenticate the wallet address for your domain.",
  },
];

export function Features(): ReactNode {
  return (
    <section className="seam features" aria-labelledby="features">
      <div className="px-4 pt-16 pb-10 sm:px-8">
        <h2
          id="features"
          className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl"
        >
          One wagmi store, replaceable UI and adapters.
        </h2>
        <p className="mt-3 max-w-[70ch] text-fd-muted-foreground text-pretty">
          The core reads connection state from wagmi, so you can change the UI or swap adapters and
          verify every failure state in automated tests.{" "}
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
        {features.map(({ glyph, title, standard, text }) => (
          <li
            key={title}
            className="flex gap-4 border-b px-4 py-7 last:border-b-0 sm:px-8 md:odd:border-e md:nth-last-2:border-b-0"
          >
            <Glyph name={glyph} className="mt-0.5 size-6 text-fd-primary" />
            <div>
              <h3 className="font-semibold tracking-[-0.01em]">{title}</h3>
              <p className="mt-1 max-w-[48ch] text-fd-muted-foreground text-pretty">
                <a
                  className="whitespace-nowrap"
                  href={`https://eips.ethereum.org/EIPS/eip-${standard.slice(4)}`}
                >
                  {standard}
                </a>
                {" · "}
                {text}
              </p>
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
