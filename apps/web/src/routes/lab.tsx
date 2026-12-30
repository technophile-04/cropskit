import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { NetworkSwitchIllustration, QrCraftIllustration } from "@/components/illustrations";
import { Lab } from "@/components/lab/lab";
import { isScenarioId, type ScenarioId } from "@/components/lab/scenarios";
import { Site } from "@/components/site";

const pageTitle = "Wallet Lab | cropskit";
const pageDescription =
  "Seven real-world wallet scenarios exercised live against the real cropskit components and state machine.";

export const Route = createFileRoute("/lab")({
  // A link to a scenario that does not exist opens the first one. Leaving the key out would keep what
  // the URL says, because the router puts the raw query under this.
  validateSearch: ({ scenario }): { scenario?: ScenarioId | undefined } => ({
    scenario: isScenarioId(scenario) ? scenario : undefined,
  }),
  head: () => ({
    meta: [
      { title: pageTitle },
      { name: "description", content: pageDescription },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: pageDescription },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: pageDescription },
    ],
  }),
  component: LabPage,
});

const details = [
  {
    title: "Inline network switching",
    text: "Switching chains never unmounts the form. The pending amount and recipient stay intact across the change.",
    illustration: <NetworkSwitchIllustration />,
  },
  {
    title: "Layout-stable QR pairing",
    text: "The pairing frame reserves its exact dimensions while the relay warms, preventing modal layout shift on arrival.",
    illustration: <QrCraftIllustration />,
  },
];

function LabPage(): ReactNode {
  const { scenario = "hung" } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The page is prerendered without a query, so the first render has to ignore it.
  const id = useHydrated() ? scenario : "hung";
  return (
    <Site>
      <header className="px-4 pt-14 pb-10 sm:px-8 lg:pt-20 lg:pb-14">
        <h1 className="text-[clamp(2.25rem,1.6rem+2.6vw,3.5rem)] leading-[1.05] font-semibold tracking-[-0.035em] text-balance">
          Wallet Lab
        </h1>
        <p className="mt-4 max-w-[54ch] text-lg text-fd-muted-foreground text-pretty">
          Seven real-world wallet scenarios exercised live against the real components.
        </p>
      </header>
      <Lab
        id={id}
        onPick={(picked) =>
          void navigate({ search: { scenario: picked }, replace: true, resetScroll: false })
        }
      />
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
          Run the same scenarios in CI.
        </h2>
        <Link
          to="/docs/$"
          params={{ _splat: "guides/test-wallet-flows" }}
          className="cut inline-flex min-h-12 items-center px-5 font-medium"
        >
          Read the guide
        </Link>
      </section>
    </Site>
  );
}
