import { UniversalProvider } from "@walletconnect/universal-provider";

const ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

/** A phone whose user scans a code and approves. It runs the real SDK, against the same relay as the app. */
export async function scanWithPhone(uri: string): Promise<void> {
  const { client } = await UniversalProvider.init({
    projectId: "phone",
    customStoragePrefix: "phone",
    telemetryEnabled: false,
  });
  client.once("session_proposal", ({ id, params }) => {
    const asked = params.optionalNamespaces["eip155"];
    const { chains = [], methods = [], events = [] } = asked ?? {};
    const accounts = chains.map((chain) => `${chain}:${ACCOUNT}`);
    void client.approve({ id, namespaces: { eip155: { chains, accounts, methods, events } } });
  });
  await client.pair({ uri });
}
