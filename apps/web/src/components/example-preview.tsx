import "./example-preview.css";
import { ClientOnly } from "@tanstack/react-router";
import {
  type ComponentType,
  lazy,
  type LazyExoticComponent,
  type ReactNode,
  Suspense,
} from "react";

type Preview = {
  Demo: LazyExoticComponent<ComponentType>;
  /** Room for the tallest that it gets, on a phone and wider, so that the page below never moves. */
  height: string;
};

const PREVIEWS: Record<string, Preview> = {
  "quick-start": {
    Demo: lazy(() => import("./docs-demos/quick-start")),
    height: "min-h-52",
  },
  "quick-start-network": {
    Demo: lazy(() => import("./docs-demos/quick-start-network")),
    height: "min-h-[21rem] sm:min-h-[18.5rem]",
  },
  discovery: {
    Demo: lazy(() => import("./docs-demos/discovery")),
    height: "min-h-[55.5rem] sm:min-h-[45rem]",
  },
  "wallet-state": {
    Demo: lazy(() => import("./docs-demos/wallet-state")),
    height: "min-h-[20rem] sm:min-h-[18rem]",
  },
  "connection-attempt": {
    Demo: lazy(() => import("./docs-demos/connection-attempt")),
    height: "min-h-[33rem] sm:min-h-[29rem]",
  },
  "send-form": {
    Demo: lazy(() => import("./docs-demos/network-form")),
    height: "min-h-[27rem] sm:min-h-[21.5rem]",
  },
  pairing: {
    Demo: lazy(() => import("./docs-demos/pairing")),
    height: "min-h-[41rem] sm:min-h-[39rem]",
  },
  "hostile-wallets": {
    Demo: lazy(() => import("./docs-demos/hostile-wallets")),
    height: "min-h-[56rem] sm:min-h-[46.5rem]",
  },
  customizer: {
    Demo: lazy(() => import("./docs-demos/customizer")),
    height: "min-h-[90rem] sm:min-h-[56rem]",
  },
  "dom-inspector": {
    Demo: lazy(() => import("./docs-demos/dom-inspector")),
    height: "min-h-[64rem] sm:min-h-[52rem]",
  },
  "connect-button": {
    Demo: lazy(() => import("./docs-demos/connect-button")),
    height: "min-h-64 sm:min-h-60",
  },
  panels: {
    Demo: lazy(() => import("./docs-demos/panels")),
    height: "min-h-[46rem] sm:min-h-[42.5rem]",
  },
  blockie: {
    Demo: lazy(() => import("./docs-demos/blockie")),
    height: "min-h-80 sm:min-h-[17rem]",
  },
  "network-switcher": {
    Demo: lazy(() => import("./docs-demos/network-switcher")),
    height: "min-h-[30.5rem] sm:min-h-[24.5rem]",
  },
  "surface-map": {
    Demo: lazy(() => import("./docs-demos/surface-map")),
    height: "min-h-[69.5rem] sm:min-h-[56rem]",
  },
  "wallet-controls": {
    Demo: lazy(() => import("./docs-demos/headless")),
    height: "min-h-[48rem] sm:min-h-[35.5rem]",
  },
};

type ExamplePreviewProps = {
  /** Which one, from the list above. */
  demo: string;
  title: string;
  /** The example that it shows, as the page has it. */
  children?: ReactNode;
};

/**
 * An example that runs in the page, next to its code. It adds nothing that the text and the code do
 * not say, because Markdown for agents leaves it out.
 */
export function ExamplePreview({ demo, title, children }: ExamplePreviewProps): ReactNode {
  const preview = PREVIEWS[demo];
  // While prerendering, so that the build fails.
  if (!preview) throw new Error(`There is no preview “${demo}”`);
  const { Demo, height } = preview;
  return (
    <figure data-preview={demo} className="preview not-prose">
      <figcaption>{title}</figcaption>
      <div className={`preview-live ${height}`}>
        <ClientOnly>
          <Suspense>
            <Demo />
          </Suspense>
        </ClientOnly>
      </div>
      {children}
    </figure>
  );
}
