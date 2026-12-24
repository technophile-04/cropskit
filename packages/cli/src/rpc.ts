import type { JsonRpcRequest } from "@cropskit/dev/local-node";
import { Failure } from "./failure.ts";

const DEADLINE_MS = 3_000;
/** A fork that starts over asks its own node for the block again, which can be far away. */
const RESET_DEADLINE_MS = 15_000;

type Answer = { result?: unknown; error?: { code: number; message: string } };

/** Speaks JSON-RPC to a node over HTTP. */
export function rpcTo(url: string): JsonRpcRequest {
  return async ({ method, params = [] }) => {
    const deadline = method.endsWith("_reset") ? RESET_DEADLINE_MS : DEADLINE_MS;
    const answer = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(deadline),
    })
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- JSON-RPC 2.0.
      .then((response) => response.json() as Promise<Answer>)
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === "TimeoutError")
          throw new Failure(
            "E_NODE_TIMEOUT",
            `The node at ${url} did not answer ${method} within ${deadline / 1000} seconds.`,
            "It runs, but is busy or stuck. Look at its output, then try again or restart it.",
            { cause },
          );
        throw new Failure(
          "E_NODE_UNREACHABLE",
          `Nothing answers at ${url}.`,
          "Start `anvil` or `npx hardhat node`, or pass the URL of a running one with --rpc.",
          { cause },
        );
      });
    if (!answer.error) return answer.result;
    const { code, message } = answer.error;
    throw Object.assign(new Error(`The node refused ${method}: ${message}`), { code });
  };
}
