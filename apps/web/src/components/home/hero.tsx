import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CopyCommand } from "@/components/brand/copy-command";
import { Glyph } from "@/components/brand/glyph";
import type { LogoId } from "@/components/brand/logo-paths";
import { Logo } from "@/components/brand/logos";
import { HeroStackIllustration } from "@/components/illustrations";
import { githubUrl } from "@/lib/shared";

const frameworks: readonly { logo: LogoId; page: string }[] = [
  { logo: "nextjs", page: "quick-start/nextjs" },
  { logo: "tanstack", page: "quick-start/tanstack-start" },
  { logo: "vite", page: "quick-start/vite" },
  { logo: "shadcn", page: "quick-start/shadcn" },
];

export function Hero({ description }: { description: string }): ReactNode {
  return (
    <section className="grid items-center lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-4 pt-14 pb-10 sm:px-8 lg:py-24">
        <h1 className="max-w-[13ch] text-[clamp(2.75rem,1.6rem+4.4vw,4.75rem)] leading-[1.02] font-semibold tracking-[-0.038em] text-balance">
          The modern wallet kit for Ethereum.
        </h1>
        <p className="mt-6 max-w-[42ch] text-lg text-fd-muted-foreground text-pretty">
          {description}
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link
            to="/docs/$"
            params={{ _splat: "" }}
            className="cut inline-flex min-h-12 items-center gap-2 px-5 font-medium"
          >
            Get started
            <Glyph name="arrow" className="size-4" />
          </Link>
          <CopyCommand command="pnpm add @cropskit/react @cropskit/ui" />
          <a
            href={githubUrl}
            className="inline-flex min-h-12 items-center font-medium sm:px-2 underline decoration-fd-border decoration-1 underline-offset-[6px] hover:decoration-fd-foreground"
          >
            GitHub
          </a>
        </div>
        <ul className="mt-12 grid grid-cols-2 gap-x-7 text-[0.9375rem] sm:flex sm:flex-wrap font-medium">
          {frameworks.map(({ logo, page }) => (
            <li key={logo}>
              <Link
                to="/docs/$"
                params={{ _splat: page }}
                className="inline-flex min-h-11 items-center gap-2.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground"
              >
                <Logo id={logo} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <figure className="px-4 pb-12 sm:px-8 lg:py-10 lg:ps-0">
        <HeroStackIllustration />
        <figcaption className="mt-2 px-[2%] text-sm text-fd-muted-foreground">
          <a
            href="https://eips.ethereum.org/EIPS/eip-6963"
            className="underline underline-offset-4"
          >
            EIP-6963
          </a>{" "}
          lets browser wallets announce themselves to your app.
        </figcaption>
      </figure>
    </section>
  );
}
