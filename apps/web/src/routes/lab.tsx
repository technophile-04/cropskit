import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { NetworkSwitchIllustration, QrCraftIllustration } from "@/components/illustrations";
import { Lab } from "@/components/lab/lab";
import { Site } from "@/components/site";

export const Route = createFileRoute("/lab")({
  head: () => ({
    meta: [
      { title: "Hostile Wallet lab | cropskit" },
      {
        name: "description",
        content: "Seven wallets that misbehave, played live against the real cropskit components.",
      },
    ],
  }),
  component: LabPage,
});

const details = [
  {
    title: "The draft stays put",
    text: "Changing network never unmounts your form. The amount and the recipient are still there after the switch.",
    illustration: <NetworkSwitchIllustration />,
  },
  {
    title: "A code that is ready to scan",
    text: "The pairing code keeps its size while it loads, so the dialog does not jump when it arrives.",
    illustration: <QrCraftIllustration />,
  },
];

function LabPage(): ReactNode {
  return (
    <Site>
      <header className="px-4 pt-14 pb-10 sm:px-8 lg:pt-20 lg:pb-14">
        <h1 className="text-[clamp(2.25rem,1.6rem+2.6vw,3.5rem)] leading-[1.05] font-semibold tracking-[-0.035em] text-balance">
          Hostile Wallet lab
        </h1>
        <p className="mt-4 max-w-[54ch] text-lg text-fd-muted-foreground text-pretty">
          Seven wallets that misbehave, played against the real components. Your own wallets stay
          out of it.
        </p>
      </header>
      <Lab />
      <section className="seam" aria-label="Details">
        <ul className="grid md:grid-cols-2">
          {details.map(({ title, text, illustration }) => (
            <li
              key={title}
              className="flex flex-col gap-7 border-b px-4 py-8 last:border-b-0 sm:px-8 md:border-b-0 md:py-10 md:first:border-e"
            >
              <div className="mx-auto w-full max-w-[27rem]">{illustration}</div>
              <div className="mt-auto">
                <h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2>
                <p className="mt-2 max-w-[46ch] text-fd-muted-foreground text-pretty">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="seam flex flex-wrap items-center justify-between gap-x-8 gap-y-6 px-4 py-12 sm:px-8 lg:py-16">
        <h2 className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
          Run them in your own tests.
        </h2>
        <Link
          to="/docs/$"
          params={{ _splat: "guides/run-agent-and-hostile-wallet-tests" }}
          className="cut inline-flex min-h-12 items-center px-5 font-medium"
        >
          Read the guide
        </Link>
      </section>
    </Site>
  );
}
