import "./playground.css";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useRef, useState } from "react";
import { Glyph } from "@/components/brand/glyph";
import { Choice } from "@/components/choice";
import { useCopy } from "@/lib/use-copy";
import type { Request, Surface } from "./live-stage";
import type { Source } from "./setups";
import { isEdgeCase, type StateId, States } from "./states";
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
import { useHasInstalledWallet } from "./use-installed-wallets";
import { usePageScheme } from "./use-page-scheme";

const LiveStage = lazy(() => import("./live-stage"));

const SOURCES: Record<Source, { name: string }> = {
  yours: { name: "Your wallet" },
  sandbox: { name: "Sandbox" },
};
const SCHEMES: Record<Scheme, { name: string }> = {
  light: { name: "Light" },
  dark: { name: "Dark" },
};

export function Playground(): ReactNode {
  const detected = useHasInstalledWallet() ? "yours" : "sandbox";
  /** Up to the visitor from the first thing that they do. Until then, a late extension may announce itself. */
  const [source = detected, setSource] = useState<Source>();
  const [found, setFound] = useState<readonly Surface[]>([]);
  const [request, setRequest] = useState<Request & { needsSandbox: boolean }>();
  /** Where the visitor is now. They may have gone on from the state that they asked for. */
  const [current, setCurrent] = useState<StateId>();
  const isBorrowed = source === "yours" && request?.needsSandbox === true;
  const app = request && isEdgeCase(request.id) ? request.id : isBorrowed ? "sandbox" : source;
  const [look, setLook] = useState<Look>(FIRST_LOOK);
  /** The stage follows the page until the visitor chooses. */
  const [chosen, setChosen] = useState<Scheme>();
  const pageScheme = usePageScheme();
  const scheme = chosen ?? pageScheme;
  const stage = useRef<HTMLDivElement>(null);
  const portal = useRef<HTMLDivElement>(null);
  const states = useRef<HTMLDivElement>(null);

  const show = (id: StateId, needsSandbox = isEdgeCase(id)): void => {
    setSource(source);
    setFound(["modal", "popover"]);
    setRequest({ id, needsSandbox, count: (request?.count ?? 0) + 1 });
    setCurrent(id);
  };
  const clear = (): void => {
    setRequest(undefined);
    setCurrent(undefined);
  };
  const close = (): void => {
    // The panel had the focus, and is about to go.
    states.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    clear();
  };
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
          <Choice
            label="Wallet source"
            options={SOURCES}
            value={app === "yours" ? "yours" : "sandbox"}
            onChange={(next) => {
              setSource(next);
              clear();
            }}
          />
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
        <div className="pg-main">
          <div
            ref={stage}
            className={`pg-stage ${scheme}`}
            data-playground-theme={look.theme}
            style={variablesOf(look, scheme)}
          >
            <ClientOnly>
              <Suspense>
                <LiveStage
                  key={app}
                  app={app}
                  stage={stage}
                  portal={portal}
                  found={found}
                  onFound={(surface) => {
                    setSource(source);
                    setFound([...found, surface]);
                  }}
                  request={request}
                  onMove={setCurrent}
                  onMissing={() => show("account", true)}
                  onClose={close}
                />
              </Suspense>
            </ClientOnly>
            <div ref={portal} />
          </div>
          <States
            ref={states}
            current={current}
            isBorrowed={isBorrowed}
            onPress={(id) => (id === current ? close() : show(id))}
          />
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
