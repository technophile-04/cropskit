import { UniversalProvider } from "@walletconnect/universal-provider";
import { answersOf } from "./simulated-wallet.ts";

const ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

/** A phone whose user scans a code and approves. It runs the real SDK, against the same relay as the app. */
export async function scanWithPhone(uri: string): Promise<void> {
  const { client } = await UniversalProvider.init({
    projectId: "phone",
    customStoragePrefix: "phone",
    telemetryEnabled: false,
  });
  const answers = answersOf("Phone");
  client.on("session_request", ({ id, topic, params: { request } }) => {
    const reply = (response: { result: unknown } | { error: { code: number; message: string } }) =>
      client.respond({ topic, response: { id, jsonrpc: "2.0", ...response } });
    const answer = async (): Promise<unknown> => answers[request.method]?.(request.params);
    void answer().then(
      (result) => reply({ result }),
      // The code for this that WalletConnect wallets use.
      () => reply({ error: { code: 5000, message: "User rejected." } }),
    );
  });
  client.once("session_proposal", ({ id, params }) => {
    const asked = params.optionalNamespaces["eip155"];
    const { chains = [], methods = [], events = [] } = asked ?? {};
    const accounts = chains.map((chain) => `${chain}:${ACCOUNT}`);
    void client.approve({ id, namespaces: { eip155: { chains, accounts, methods, events } } });
  });
  await client.pair({ uri });
}
