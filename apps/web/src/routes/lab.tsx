import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { baseOptions } from "@/lib/layout.shared";

export const Route = createFileRoute("/lab")({
  head: () => ({ meta: [{ title: "Hostile Wallet lab | cropskit" }] }),
  component: Lab,
});

// The Hostile Wallet QA lab mounts here.
function Lab() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-6 py-20">
        <h1 className="text-3xl font-semibold tracking-tight">Hostile Wallet lab</h1>
        <p className="text-fd-muted-foreground">
          The lab is not built yet. The same wallets run in your tests today.
        </p>
        <Link
          to="/docs/$"
          params={{ _splat: "guides/run-agent-and-hostile-wallet-tests" }}
          className="text-sm font-medium underline underline-offset-4"
        >
          Run Agent & Hostile Wallet Tests
        </Link>
      </div>
    </HomeLayout>
  );
}
