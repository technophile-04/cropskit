import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { baseOptions } from "@/lib/layout.shared";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "cropskit: wallet connection for wagmi v3" },
      {
        name: "description",
        content: "Wallet connection for wagmi v3 and viem v2. Small, quiet, MIT.",
      },
    ],
  }),
  component: Home,
});

const links = [
  { splat: "quick-start/nextjs", title: "Next.js", text: "App Router, server rendering" },
  { splat: "quick-start/tanstack-start", title: "TanStack Start", text: "Server rendering" },
  { splat: "quick-start/vite", title: "Vite", text: "Client-rendered React" },
  { splat: "quick-start/shadcn", title: "shadcn/ui Registry", text: "Own the markup" },
];

function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-6 py-20">
        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            Wallet connection for wagmi v3 and viem v2.
          </h1>
          <p className="text-lg text-fd-muted-foreground">Small, quiet, MIT.</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {links.map(({ splat, title, text }) => (
            <li key={splat}>
              <Link
                to="/docs/$"
                params={{ _splat: splat }}
                className="flex flex-col gap-1 rounded-lg border bg-fd-card p-4 transition-colors hover:bg-fd-accent"
              >
                <span className="font-medium">{title}</span>
                <span className="text-sm text-fd-muted-foreground">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link
          to="/docs/$"
          params={{ _splat: "learn/why-cropskit" }}
          className="text-sm font-medium underline underline-offset-4"
        >
          Why cropskit
        </Link>
      </div>
    </HomeLayout>
  );
}
