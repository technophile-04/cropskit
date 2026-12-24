import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { appName, docsRoute } from "./shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: appName },
    links: [
      { text: "Docs", url: docsRoute, active: "nested-url" },
      { text: "Lab", url: "/lab" },
    ],
  };
}
