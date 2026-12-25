import "@cropskit/ui/styles.css";
import { ConnectPanel } from "@cropskit/ui";
import { type ReactNode, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { HOSTILE_APPS } from "@/lib/sandbox/hostile-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";

const FAILURES = {
  locked: {
    name: "Locked",
    note: "The Wallet waits for a password and never answers. After 4 seconds the panel says where to look, and Back cancels the attempt.",
  },
  rejecting: {
    name: "Declined",
    note: "The user declines in the Wallet. Try again asks the same Wallet, without a detour through the list.",
  },
};

/** Two attempts that fail, and the way out of each. */
export default function ConnectionAttempt(): ReactNode {
  const [failure, setFailure] = useState<keyof typeof FAILURES>("locked");
  return (
    <DemoStage
      controls={
        <Choice label="In the Wallet" options={FAILURES} value={failure} onChange={setFailure} />
      }
      note={FAILURES[failure].note}
    >
      <Sandbox key={failure} create={HOSTILE_APPS[failure]}>
        {() => <ConnectPanel />}
      </Sandbox>
    </DemoStage>
  );
}
