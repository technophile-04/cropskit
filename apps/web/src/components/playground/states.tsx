import { Link } from "@tanstack/react-router";
import type { ReactNode, Ref } from "react";

const FLOW = { connect: "Connect", qr: "QR", account: "Account" };
const EDGE_CASES = { locked: "Locked", declined: "Declined", "wrong-network": "Wrong network" };

export type FlowId = keyof typeof FLOW;
export type EdgeCaseId = keyof typeof EDGE_CASES;
export type StateId = FlowId | EdgeCaseId;

export const isEdgeCase = (id: StateId): id is EdgeCaseId => id in EDGE_CASES;

const NOTES: Record<EdgeCaseId, string> = {
  locked: "The prompt never shows. The app says where to look, and going back cancels cleanly.",
  declined: "The user said no. The app gets one error code, E_USER_REJECTED, and can ask again.",
  "wrong-network":
    "The wallet is on a network this app does not support. Switching keeps it connected.",
};

const GROUPS: { label: string; states: Partial<Record<StateId, string>> }[] = [
  { label: "Flow", states: FLOW },
  { label: "Edge cases", states: EDGE_CASES },
];

type StatesProps = {
  ref: Ref<HTMLDivElement>;
  /** The state on the stage, if any. */
  current: StateId | undefined;
  /** The visitor chose their own wallet, and the state needs one that does as it is told. */
  isBorrowed: boolean;
  onPress: (id: StateId) => void;
};

/** Puts any state of the kit on the stage. Pressing the current one takes it off again. */
export function States({ ref, current, isBorrowed, onPress }: StatesProps): ReactNode {
  const note = current && isEdgeCase(current) ? NOTES[current] : undefined;
  return (
    <div ref={ref} className="pg-states">
      <div>
        {GROUPS.map(({ label, states }) => (
          <div key={label} role="group" aria-label={label}>
            <span aria-hidden="true">{label}</span>
            {Object.entries(states).map(([id, name]) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === current}
                // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.entries` forgets the keys.
                onClick={() => onPress(id as StateId)}
              >
                {name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="pg-note">
        <p role="status">
          {note ?? "Each state is the real component, running live."}
          {isBorrowed && <span> Your wallet is not used here.</span>}
        </p>
        {note !== undefined && <Link to="/lab">See it in the lab</Link>}
      </div>
    </div>
  );
}
