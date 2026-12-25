import "@cropskit/ui/styles.css";
import { wallet } from "@cropskit/core/config";
import { delayedDiscoveryWallet, mockWallet } from "@cropskit/testing";
import { ConnectPanel } from "@cropskit/ui";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { EIP1193Provider } from "viem";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { sandboxConfig } from "@/lib/sandbox/config";
import { demoPhone, icon } from "@/lib/sandbox/demo-wallets";
import { hearOnly } from "@/lib/sandbox/hear-only";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

const CONFIGURED_RDNS = "org.cropskit.sandbox";

const EXTENSIONS = {
  own: { name: "Unique", rdns: "org.cropskit.late" },
  same: { name: "Same as configured", rdns: CONFIGURED_RDNS },
};
type ExtensionId = keyof typeof EXTENSIONS;

const GROUPS = {
  installed: { name: "installed" },
  social: { name: "social" },
  hardware: { name: "hardware" },
};
type GroupId = keyof typeof GROUPS;

/** An app with a Wallet in its config, and an extension that is slower than the page. */
function lateApp(extension: ExtensionId, group: GroupId) {
  const late = delayedDiscoveryWallet({
    announceAfterMs: 1_500,
    name: "Late Extension",
    rdns: EXTENSIONS[extension].rdns,
    icon: icon("#3d33b8", "M16 6a10 10 0 1 0 .1 0M16 10v6l4 3"),
  });
  const stopFilter = hearOnly([late.provider]);
  const configured = mockWallet({
    name: "Sandbox Browser",
    rdns: CONFIGURED_RDNS,
    icon: icon("#0f6e6e", "M7 8h18v16H7zm0 5h18M10 10.5h1.5m2 0h1.5"),
  });
  const phone = demoPhone();
  return {
    config: sandboxConfig({
      connectors: [wallet(configured, { group }), wallet(phone.connector, { group: "mobile" })],
      discovers: true,
    }),
    provider: late.provider,
    scan: phone.scan,
    dispose() {
      late.uninstall();
      stopFilter();
    },
  };
}

/** What `useWallets` lists while an extension announces itself, and how metadata groups it. */
export default function Discovery(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [extension, setExtension] = useState<ExtensionId>("own");
  const [group, setGroup] = useState<GroupId>("installed");
  const [visit, setVisit] = useState(0);
  const create = useCallback(() => lateApp(extension, group), [extension, group]);
  const key = `${extension} ${group} ${visit}`;
  /** The page load in which the extension was last heard. */
  const [heardIn, setHeardIn] = useState<string>();
  return (
    <DemoStage
      ref={stage}
      controls={
        <>
          <Choice
            label="rdns of the extension"
            options={EXTENSIONS}
            value={extension}
            onChange={setExtension}
          />
          <Choice
            label="group of the configured Wallet"
            options={GROUPS}
            value={group}
            onChange={setGroup}
          />
          <button type="button" onClick={() => setVisit(visit + 1)}>
            Load again
          </button>
        </>
      }
      note={heardIn === key ? NOTES[extension] : "An extension is about to announce itself."}
    >
      <Sandbox key={key} create={create}>
        {({ provider, scan }) => (
          <>
            <Ear provider={provider} onHeard={() => setHeardIn(key)} />
            <ConnectPanel />
            <ScanButton stage={stage} onScan={scan}>
              Simulate phone scan
            </ScanButton>
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}

const NOTES: Record<ExtensionId, string> = {
  own: "Announced 1.5 seconds after the page loaded, with an rdns that no other Wallet has. It gets a row of its own.",
  same: "Announced 1.5 seconds after the page loaded, with the rdns of Sandbox Browser. Both reach the same Wallet, so there is still one row.",
};

type EarProps = { provider: EIP1193Provider; onHeard: () => void };

/** Hears the announcement, which leaves no trace in the list when it is a duplicate. */
function Ear({ provider, onHeard }: EarProps): ReactNode {
  const onAnnounce = useEffectEvent((event: Event) => {
    if (event instanceof CustomEvent && event.detail?.provider === provider) onHeard();
  });
  useEffect(() => {
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);
  return null;
}
