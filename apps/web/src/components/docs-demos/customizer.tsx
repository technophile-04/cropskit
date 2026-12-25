import "@cropskit/ui/styles.css";
import { AccountPanel, ConnectButton, ConnectPanel } from "@cropskit/ui";
import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
import { Toggle } from "@/components/toggle";
import { browserApp, returningApp } from "@/lib/sandbox/demo-app";
import { VITALIK } from "@/lib/sandbox/demo-chain";
import { Sandbox } from "@/lib/sandbox/sandbox";
import {
  type AccentId,
  ACCENTS,
  CORNERS,
  type CornersId,
  cssOf,
  type Scheme,
  SCHEMES,
  themeOfBoth,
} from "@/lib/sandbox/themes";
import { usePageScheme } from "@/lib/sandbox/use-page-scheme";

const connectedApp = () => returningApp({ accounts: [VITALIK] });

/** The `Checkout` section of the page, with tokens to choose. */
export default function Customizer(): ReactNode {
  const section = useRef<HTMLDivElement>(null);
  const pageScheme = usePageScheme();
  const [accent, setAccent] = useState<AccentId>("jade");
  const [corners, setCorners] = useState<CornersId>("soft");
  const [chosen, setChosen] = useState<Scheme>();
  const [isScoped, setIsScoped] = useState(true);
  const scheme = chosen ?? pageScheme;
  const tokens = themeOfBoth(accent, corners);
  const portalContainer = isScoped ? section : undefined;
  return (
    <DemoStage
      ref={section}
      className={scheme}
      style={tokens}
      controls={
        <>
          <Choice
            label="Accent"
            kind="swatches"
            options={ACCENTS}
            value={accent}
            colorOf={(id) => ACCENTS[id][scheme].primary}
            onChange={setAccent}
          />
          <Choice label="Radius" options={CORNERS} value={corners} onChange={setCorners} />
          <Choice label="Color scheme" options={SCHEMES} value={scheme} onChange={setChosen} />
          <Toggle isOn={isScoped} onChange={setIsScoped}>
            portalContainer
          </Toggle>
        </>
      }
      output={<Readout label="Section tokens">{cssOf(tokens, ".checkout")}</Readout>}
      note={
        isScoped
          ? "The dialog mounts in the section, so it gets the tokens too. Press Connect wallet to see it."
          : "The dialog mounts in <body>, outside the section and its tokens. Press Connect wallet to see it."
      }
    >
      <div className="preview-pair">
        <Sandbox create={browserApp}>
          {() => (
            <div>
              <ConnectButton resolveEns portalContainer={portalContainer} />
              <ConnectPanel />
            </div>
          )}
        </Sandbox>
        <Sandbox create={connectedApp}>
          {() => (
            <div>
              <ConnectButton resolveEns portalContainer={portalContainer} />
              <AccountPanel resolveEns showBalance />
            </div>
          )}
        </Sandbox>
      </div>
    </DemoStage>
  );
}
