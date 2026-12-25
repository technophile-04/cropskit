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
  /**
   * Room for the tallest that it gets, so that the page below never moves: on a phone, wider, and
   * wider with the larger controls that a finger needs.
   */
  height: string;
};

const PREVIEWS: Record<string, Preview> = {
  "quick-start": {
    Demo: lazy(() => import("./docs-demos/quick-start")),
    height: "min-h-[11.25rem] sm:min-h-[10rem]",
  },
  "quick-start-network": {
    Demo: lazy(() => import("./docs-demos/quick-start-network")),
    height: "min-h-[20.5rem] sm:min-h-[18rem] sm:pointer-coarse:min-h-[19.25rem]",
  },
  discovery: {
    Demo: lazy(() => import("./docs-demos/discovery")),
    height: "min-h-[39.25rem] sm:min-h-[33.5rem] sm:pointer-coarse:min-h-[34.25rem]",
  },
  "wallet-group": {
    Demo: lazy(() => import("./docs-demos/wallet-group")),
    height: "min-h-[48.5rem] sm:min-h-[42rem] sm:pointer-coarse:min-h-[44rem]",
  },
  "wallet-state": {
    Demo: lazy(() => import("./docs-demos/wallet-state")),
    height: "min-h-[19.75rem] sm:min-h-[15rem] sm:pointer-coarse:min-h-[15.75rem]",
  },
  "connection-attempt": {
    Demo: lazy(() => import("./docs-demos/connection-attempt")),
    height: "min-h-[32.25rem] sm:min-h-[28.75rem] sm:pointer-coarse:min-h-[29.5rem]",
  },
  "send-form": {
    Demo: lazy(() => import("./docs-demos/network-form")),
    height: "min-h-[26.5rem] sm:min-h-[21.5rem] sm:pointer-coarse:min-h-[22.25rem]",
  },
  pairing: {
    Demo: lazy(() => import("./docs-demos/pairing")),
    height: "min-h-[44rem] sm:min-h-[38.25rem]",
  },
  "hostile-wallets": {
    Demo: lazy(() => import("./docs-demos/hostile-wallets")),
    height: "min-h-[56.25rem] sm:min-h-[46.5rem] sm:pointer-coarse:min-h-[50.75rem]",
  },
  customizer: {
    Demo: lazy(() => import("./docs-demos/customizer")),
    height: "min-h-[57.75rem] sm:min-h-[52.5rem] sm:pointer-coarse:min-h-[60.75rem]",
  },
  "dom-inspector": {
    Demo: lazy(() => import("./docs-demos/dom-inspector")),
    height: "min-h-[62.25rem] sm:min-h-[50rem] sm:pointer-coarse:min-h-[51.75rem]",
  },
  "connect-button": {
    Demo: lazy(() => import("./docs-demos/connect-button")),
    height: "min-h-[15rem] sm:min-h-[13.25rem] sm:pointer-coarse:min-h-[13.75rem]",
  },
  panels: {
    Demo: lazy(() => import("./docs-demos/panels")),
    height: "min-h-[47.75rem] sm:min-h-[41.75rem] sm:pointer-coarse:min-h-[43.25rem]",
  },
  blockie: {
    Demo: lazy(() => import("./docs-demos/blockie")),
    height: "min-h-[20.25rem] sm:min-h-[15.5rem] sm:pointer-coarse:min-h-[16.25rem]",
  },
  "network-switcher": {
    Demo: lazy(() => import("./docs-demos/network-switcher")),
    height: "min-h-[33.25rem] sm:min-h-[22.75rem] sm:pointer-coarse:min-h-[29.25rem]",
  },
  "surface-map": {
    Demo: lazy(() => import("./docs-demos/surface-map")),
    height: "min-h-[60.75rem] sm:min-h-[54.25rem] sm:pointer-coarse:min-h-[58rem]",
  },
  "wallet-controls": {
    Demo: lazy(() => import("./docs-demos/headless")),
    height: "min-h-[47.75rem] sm:min-h-[37.75rem]",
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
