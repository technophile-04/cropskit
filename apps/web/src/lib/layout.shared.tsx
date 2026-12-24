import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { Mark } from "@/components/brand/mark";
import { appName, docsRoute, githubUrl } from "./shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <>
          <Mark />
          {appName}
        </>
      ),
    },
    githubUrl,
    links: [
      { text: "Playground", url: "/#playground", active: "none" },
      { text: "Docs", url: docsRoute, active: "nested-url" },
      { text: "Lab", url: "/lab" },
    ],
  };
}
