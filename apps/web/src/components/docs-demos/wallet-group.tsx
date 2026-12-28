import "@cropskit/ui/styles.css";
import { wallet } from "@cropskit/core/config";
import { mockWallet } from "@cropskit/testing";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { WalletApp } from "@/components/wallet-panels";
import { sandboxConfig } from "@/lib/sandbox/config";
import { demoPhone, SANDBOX_BROWSER } from "@/lib/sandbox/demo-wallets";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

const GROUPS = {
  installed: { name: "installed" },
  social: { name: "social" },
  hardware: { name: "hardware" },
};
type GroupId = keyof typeof GROUPS;

function groupedApp(group: GroupId) {
  const phone = demoPhone();
  const connectors = [
    wallet(mockWallet(SANDBOX_BROWSER), { group }),
    wallet(phone, { group: "mobile" }),
  ];
  return { config: sandboxConfig({ connectors }), scan: () => phone.approve() };
}

/** The `wallet` call of the page, with a group to choose. */
export default function WalletGroup(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState<GroupId>("installed");
  const create = useCallback(() => groupedApp(group), [group]);
  return (
    <DemoStage
      ref={stage}
      controls={
        <Choice label="Sandbox Browser group" options={GROUPS} value={group} onChange={setGroup} />
      }
      note="The heading above Sandbox Browser follows its group. The phone stays in the mobile group."
    >
      <Sandbox key={group} create={create}>
        {({ scan }) => (
          <>
            <WalletApp />
            <ScanButton stage={stage} onScan={scan}>
              Simulate phone scan
            </ScanButton>
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}
