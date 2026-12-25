import "@cropskit/ui/styles.css";
import { delayedDiscoveryWallet, mockWallet } from "@cropskit/testing";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useState } from "react";
import type { EIP1193Provider } from "viem";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { WalletApp } from "@/components/wallet-panels";
import { sandboxConfig } from "@/lib/sandbox/config";
import { icon, SANDBOX_BROWSER } from "@/lib/sandbox/demo-wallets";
import { hearOnly } from "@/lib/sandbox/hear-only";
import { Sandbox } from "@/lib/sandbox/sandbox";

const CONFIGURED_RDNS = "org.cropskit.sandbox";

const EXTENSIONS = {
  own: { name: "Unique", rdns: "org.cropskit.late" },
  same: { name: "Same as configured", rdns: CONFIGURED_RDNS },
};
type ExtensionId = keyof typeof EXTENSIONS;

/** An app with a Wallet in its config, and an extension that is slower than the page. */
function lateApp(extension: ExtensionId) {
  const late = delayedDiscoveryWallet({
    announceAfterMs: 1_500,
    name: "Late Extension",
    rdns: EXTENSIONS[extension].rdns,
    icon: icon("#3d33b8", "M16 6a10 10 0 1 0 .1 0M16 10v6l4 3"),
  });
  const stopFilter = hearOnly([late.provider]);
  const configured = mockWallet({ ...SANDBOX_BROWSER, rdns: CONFIGURED_RDNS });
  return {
    config: sandboxConfig({ connectors: [configured], discovers: true }),
    provider: late.provider,
    dispose() {
      late.uninstall();
      stopFilter();
    },
  };
}

/** What `useWallets` lists while an extension announces itself. */
export default function Discovery(): ReactNode {
  const [run, setRun] = useState<{ extension: ExtensionId; count: number }>({
    extension: "own",
    count: 0,
  });
  const { extension, count } = run;
  const start = (next: ExtensionId): void => setRun({ extension: next, count: count + 1 });
  const create = useCallback(() => lateApp(extension), [extension]);
  /** The run in which the extension was last heard. */
  const [heardIn, setHeardIn] = useState<number>();
  return (
    <DemoStage
      controls={
        <>
          <Choice label="Extension rdns" options={EXTENSIONS} value={extension} onChange={start} />
          <button type="button" onClick={() => start(extension)}>
            Load again
          </button>
        </>
      }
      note={heardIn === count ? NOTES[extension] : "An extension is about to announce itself."}
    >
      <Sandbox key={count} create={create}>
        {({ provider }) => (
          <>
            <Ear provider={provider} onHeard={() => setHeardIn(count)} />
            <WalletApp />
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}

const NOTES: Record<ExtensionId, string> = {
  own: "Announced 1.5 seconds after the page loaded, with an rdns that no other Wallet has. It gets a row of its own.",
  same: "Announced 1.5 seconds after the page loaded, with the same rdns as Sandbox Browser. Both reach the same Wallet, so there is still one row.",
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
