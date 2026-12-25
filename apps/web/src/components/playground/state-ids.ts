export const FLOW = { connect: "Connect", qr: "QR", account: "Account" };
export const EDGE_CASES = {
  locked: "Locked",
  declined: "Declined",
  "wrong-network": "Wrong network",
};

export type FlowId = keyof typeof FLOW;
export type EdgeCaseId = keyof typeof EDGE_CASES;
export type StateId = FlowId | EdgeCaseId;

export const isEdgeCase = (id: StateId): id is EdgeCaseId => id in EDGE_CASES;
