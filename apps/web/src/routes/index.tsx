import "@/components/home/home.css";
import { createFileRoute } from "@tanstack/react-router";
import { Ecosystem, Standards } from "@/components/home/ecosystem";
import { Hero } from "@/components/home/hero";
import { Install } from "@/components/home/install";
import { Pillars } from "@/components/home/pillars";
import { WholeLoop } from "@/components/home/whole-loop";
import { Playground } from "@/components/playground/playground";
import { Site } from "@/components/site";

const pageTitle = "cropskit | The modern wallet kit for Ethereum";
const pageDescription =
  "Customizable UI you can own, EIP-native reliability on wagmi and viem, and agent-friendly local tooling.";

export const Route = createFileRoute("/")({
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
  component: Home,
});

function Home() {
  return (
    <Site>
      <Hero description={pageDescription} />
      <Playground />
      <WholeLoop />
      <Pillars />
      <Standards />
      <Ecosystem />
      <Install />
    </Site>
  );
}
