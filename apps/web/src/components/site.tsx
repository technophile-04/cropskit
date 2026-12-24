import { Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import type { ReactNode } from "react";
import { baseOptions } from "@/lib/layout.shared";
import { appName, githubUrl } from "@/lib/shared";
import { Mark } from "./brand/mark";

const linkClass =
  "inline-flex min-h-11 items-center text-fd-muted-foreground transition-colors hover:text-fd-foreground";

/** The frame of every page outside of the docs. */
export function Site({ children }: { children: ReactNode }): ReactNode {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="sheet flex flex-1 flex-col">
        {children}
        <footer className="seam mt-auto flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-6 text-sm sm:px-8">
          <p className="inline-flex items-center gap-2.5 font-semibold">
            <Mark />
            {appName}
            <span className="font-normal text-fd-muted-foreground">MIT licensed</span>
          </p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
            <Link to="/docs/$" params={{ _splat: "" }} className={linkClass}>
              Docs
            </Link>
            <Link to="/docs/$" params={{ _splat: "guides/benchmarks" }} className={linkClass}>
              Benchmarks
            </Link>
            <Link to="/lab" className={linkClass}>
              Lab
            </Link>
            <a href={githubUrl} className={linkClass}>
              GitHub
            </a>
          </nav>
        </footer>
      </div>
    </HomeLayout>
  );
}
