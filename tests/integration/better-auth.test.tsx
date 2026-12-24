// @vitest-environment jsdom
import { useSiwe } from "@cropskit/react/siwe";
import { mockWallet } from "@cropskit/testing";
import { act, screen, waitFor } from "@testing-library/react";
import { http } from "viem";
import { createSiweMessage } from "viem/siwe";
import { expect, test } from "vite-plus/test";
import { createConfig } from "wagmi";
import { connect } from "wagmi/actions";
import { mainnet } from "wagmi/chains";
import { betterAuthApp } from "../../packages/core/test/better-auth-server.ts";
import { ALICE, BOB, sign } from "../../packages/react/test/siwe-server.ts";
import { find, memory, open } from "./app.tsx";

test("Better Auth signs one account out when another one connects after a reload", async () => {
  const { adapter, cookies } = betterAuthApp(window.location.host);
  const request = { address: ALICE, chainId: mainnet.id, signal: new AbortController().signal };
  const message = createSiweMessage({
    address: ALICE,
    chainId: mainnet.id,
    domain: window.location.host,
    nonce: await adapter.getNonce(request),
    uri: window.location.origin,
    version: "1",
  });
  const signature = await sign(message, ALICE);
  await expect(adapter.verify({ ...request, message, signature })).resolves.toBe(true);
  const session = [...cookies.keys()].filter((name) => name.includes("session"));
  expect(session).not.toEqual([]);

  // A new page knows nothing about Alice. All that is left of her is the cookie.
  function Status() {
    return <output>{useSiwe(adapter).session.status}</output>;
  }
  const config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    connectors: [mockWallet({ accounts: [BOB] })],
    ssr: true,
    storage: memory(),
  });
  open(config, <Status />);
  await act(() => connect(config, { connector: find(config, "mock") }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("signed-out"));

  expect([...cookies.keys()].filter((name) => session.includes(name))).toEqual([]);
  await expect(adapter.getSession?.(request)).resolves.toBeNull();
});
