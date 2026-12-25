import "@cropskit/ui/styles.css";
import { AccountPanel, ConnectButton, ConnectPanel } from "@cropskit/ui";
import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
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

const PORTALS = {
  section: {
    name: "section",
    note: "The dialog mounts in the section, so it gets the tokens too. Press Connect wallet to see it.",
  },
  body: {
    name: "not set",
    note: "The dialog mounts in <body>, where the tokens of the section do not reach. Press Connect wallet to see it.",
  },
};

const connectedApp = () => returningApp({ accounts: [VITALIK] });

/** The `Checkout` section of the page, with tokens to choose. */
export default function Customizer(): ReactNode {
  const section = useRef<HTMLDivElement>(null);
  const pageScheme = usePageScheme();
  const [accent, setAccent] = useState<AccentId>("jade");
  const [corners, setCorners] = useState<CornersId>("soft");
  const [chosen, setChosen] = useState<Scheme>();
  const [portal, setPortal] = useState<keyof typeof PORTALS>("section");
  const scheme = chosen ?? pageScheme;
  const tokens = themeOfBoth(accent, corners);
  const portalContainer = portal === "section" ? section : undefined;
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
          <Choice label="portalContainer" options={PORTALS} value={portal} onChange={setPortal} />
        </>
      }
      output={<Readout label="Tokens on the section">{cssOf(tokens, ".checkout")}</Readout>}
      note={PORTALS[portal].note}
    >
      <div className="preview-pair">
        <Sandbox create={browserApp}>
          {() => (
            <div>
              <ConnectButton portalContainer={portalContainer} />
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
