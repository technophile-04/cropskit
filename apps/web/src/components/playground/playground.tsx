import "./playground.css";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useRef, useState } from "react";
import { Glyph } from "@/components/brand/glyph";
import { Choice } from "@/components/choice";
import { useCopy } from "@/lib/use-copy";
import type { Mode } from "./live-stage";
import {
  ACCENTS,
  CORNERS,
  cssOf,
  FIRST_LOOK,
  isFixed,
  type Look,
  lookOf,
  type Scheme,
  THEMES,
  variablesOf,
} from "./themes";
import { usePageScheme } from "./use-page-scheme";

const LiveStage = lazy(() => import("./live-stage"));

const MODES: Record<Mode, { name: string }> = {
  demo: { name: "Demo" },
  real: { name: "My wallets" },
};
const SCHEMES: Record<Scheme, { name: string }> = {
  light: { name: "Light" },
  dark: { name: "Dark" },
};

export function Playground(): ReactNode {
  const [mode, setMode] = useState<Mode>("demo");
  const [look, setLook] = useState<Look>(FIRST_LOOK);
  /** The stage follows the page until the visitor chooses. */
  const [chosen, setChosen] = useState<Scheme>();
  const pageScheme = usePageScheme();
  const scheme = chosen ?? pageScheme;
  const portal = useRef<HTMLDivElement>(null);
  return (
    <section id="playground" className="scroll-mt-14" aria-labelledby="playground-title">
      {/* Not on the section: a popover inside of a positioned element starts out in the wrong place,
          takes the focus there, and the page scrolls after it. */}
      <div className="seam" />
      <h2 id="playground-title" className="sr-only">
        Playground
      </h2>
      <div className="grid lg:grid-cols-[17.5rem_minmax(0,1fr)]">
        <div className="pg-controls">
          <Choice label="Wallets" options={MODES} value={mode} onChange={setMode} />
          <Choice
            label="Theme"
            kind="list"
            options={THEMES}
            value={look.theme}
            onChange={(theme) => setLook(lookOf(theme, look))}
          />
          <Choice
            label="Accent"
            kind="swatches"
            options={ACCENTS}
            value={look.accent}
            isDisabled={isFixed(look.theme)}
            colorOf={(id) => ACCENTS[id][scheme].primary}
            onChange={(accent) => setLook({ ...look, accent })}
          />
          <Choice
            label="Corners"
            options={CORNERS}
            value={look.corners}
            isDisabled={isFixed(look.theme)}
            onChange={(corners) => setLook({ ...look, corners })}
          />
          <Choice label="Stage" options={SCHEMES} value={scheme} onChange={setChosen} />
          <CopyTheme css={cssOf(look, scheme)} />
        </div>
        <div
          className={`pg-stage ${scheme}`}
          data-playground-theme={look.theme}
          style={variablesOf(look, scheme)}
        >
          <ClientOnly>
            <Suspense>
              <LiveStage key={mode} mode={mode} portal={portal} />
            </Suspense>
          </ClientOnly>
          <div ref={portal} />
        </div>
      </div>
    </section>
  );
}

function CopyTheme({ css }: { css: string }): ReactNode {
  const { outcome, copy } = useCopy();
  const isCopied = outcome === "copied";
  return (
    <button type="button" className="pg-copy" onClick={() => void copy(css)}>
      <Glyph name={isCopied ? "check" : "copy"} className="size-4" />
      <span role="status">
        {isCopied ? "Copied" : outcome === "failed" ? "Couldn’t copy" : "Copy theme"}
      </span>
    </button>
  );
}
