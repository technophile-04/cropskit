import "@/components/home/home.css";
import { createFileRoute } from "@tanstack/react-router";
import { Bento } from "@/components/home/bento";
import { Ecosystem, Features } from "@/components/home/features";
import { Hero } from "@/components/home/hero";
import { Install } from "@/components/home/install";
import { Playground } from "@/components/playground/playground";
import { Site } from "@/components/site";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "cropskit: the modern wallet kit for Ethereum" },
      {
        name: "description",
        content: "Minimal defaults, ownable UI, and agent-ready local tooling. For wagmi and viem.",
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <Site>
      <Hero />
      <Playground />
      <Bento />
      <Features />
      <Ecosystem />
      <Install />
    </Site>
  );
}
