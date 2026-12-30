import "./playground.css";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { ACCENTS, CORNERS, type Scheme, SCHEMES } from "@/lib/sandbox/themes";
import { usePageScheme } from "@/lib/sandbox/use-page-scheme";
import { useStage } from "@/lib/sandbox/use-slot";
import type { Staging } from "./live-stage";
import { type StageRequest, stateOn, type Surface, surfaceOn } from "./on-stage";
import type { Source } from "./setups";
import { isEdgeCase, type StateId } from "./state-ids";
import { States } from "./states";
import { FIRST_LOOK, isFixed, type Look, lookOf, STYLES, variablesOf } from "./themes";
import { useHasInstalledWallet } from "./use-installed-wallets";
import { ViewCode } from "./view-code";

const LiveStage = lazy(() => import("./live-stage"));

const SOURCES: Record<Source, { name: string }> = {
  yours: { name: "Your wallet" },
  sandbox: { name: "Sandbox" },
};

export function Playground(): ReactNode {
  const detected = useHasInstalledWallet() ? "yours" : "sandbox";
  /** Up to the visitor from the first thing that they do. Until then, a late extension may announce itself. */
  const [source = detected, setSource] = useState<Source>();
  const [found, setFound] = useState<readonly Surface[]>([]);
  const [request, setRequest] = useState<StageRequest>();
  /** States run on wallets of the sandbox alone. The visitor's own stays as it is, and out of sight. */
  const isBorrowed = source === "yours" && request !== undefined;
  const app = request && isEdgeCase(request.id) ? request.id : isBorrowed ? "sandbox" : source;
  const [look, setLook] = useState<Look>(FIRST_LOOK);
  /** The stage follows the page until the visitor chooses. */
  const [chosen, setChosen] = useState<Scheme>();
  const pageScheme = usePageScheme();
  const scheme = chosen ?? pageScheme;
  const stage = useRef<HTMLDivElement>(null);
  const portal = useRef<HTMLDivElement>(null);
  const states = useRef<HTMLDivElement>(null);
  const open = useStage(stage, surfaceOn);
  if (open && !found.includes(open)) {
    setSource(source);
    setFound([...found, open]);
  }
  /** What was ready last. The stage goes on with it until there is something else to show. */
  const [staged, setStaged] = useState<Staging>();
  const current = useStage(stage, (element) => request && stateOn(element, request));

  const show = (id: StateId): void => {
    setSource(source);
    setFound(["modal", "popover"]);
    setRequest({ id, count: (request?.count ?? 0) + 1 });
  };
  const clear = (): void => setRequest(undefined);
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
            label="Style"
            kind="list"
            options={STYLES}
            value={look.style}
            onChange={(style) => setLook(lookOf(style, look))}
          />
          <Choice
            label="Accent"
            kind="swatches"
            options={ACCENTS}
            value={look.accent}
            isDisabled={isFixed(look.style)}
            colorOf={(id) => ACCENTS[id][scheme].primary}
            onChange={(accent) => setLook({ ...look, accent })}
          />
          <Choice
            label="Corners"
            options={CORNERS}
            value={look.corners}
            isDisabled={isFixed(look.style)}
            onChange={(corners) => setLook({ ...look, corners })}
          />
          <Choice label="Stage" options={SCHEMES} value={scheme} onChange={setChosen} />
        </div>
        <div className="pg-main">
          <div
            ref={stage}
            className={`pg-stage ${scheme} ${look.style}`}
            style={variablesOf(look, scheme)}
          >
            <ClientOnly>
              <Suspense>
                <LiveStage
                  app={app}
                  request={request}
                  staged={staged}
                  onReady={setStaged}
                  isHeadless={look.style === "command"}
                  stage={stage}
                  portal={portal}
                  found={found}
                  open={open}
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
      <ViewCode look={look} scheme={scheme} />
    </section>
  );
}
