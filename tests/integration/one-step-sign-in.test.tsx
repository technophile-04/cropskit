// @vitest-environment jsdom
import { baseAccountWallet } from "@cropskit/base-account";
import { useSiwe } from "@cropskit/react/siwe";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test } from "vite-plus/test";
import { http } from "viem";
import { type Connector, createConfig, useConfig } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { baseAccount, closeWindow } from "../../packages/base-account/test/base-account-sdk.ts";
import { siweServer } from "../../packages/react/test/siwe-server.ts";
import { memory, open } from "./app.tsx";

beforeEach(() => baseAccount.reset());

const shows = (status: string) =>
  waitFor(() => expect(screen.getByRole("status").textContent).toBe(status));

function setup() {
  const server = siweServer();
  function SignIn() {
    const { session, signIn } = useSiwe(server);
    const [connector]: readonly Connector[] = useConfig().connectors;
    return (
      <>
        <button type="button" onClick={() => connector && signIn({ connector })}>
          Sign in
        </button>
        <output>{session.status === "failed" ? session.error.code : session.status}</output>
      </>
    );
  }
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [baseAccountWallet()],
    ssr: true,
    storage: memory(),
  });
  open(config, <SignIn />);
  return { config, server, click: () => fireEvent.click(screen.getByRole("button")) };
}

test("Base Account connects and signs in with one window", async () => {
  const { config, server, click } = setup();
  await shows("disconnected");
  click();
  await shows("signed-in");
  // Its stand-in throws on `personal_sign`, so there was no second request either.
  expect(baseAccount.onOpen).toHaveBeenCalledTimes(1);
  expect(server.getNonce).toHaveBeenCalledTimes(1);
  expect(server.session).toBe(baseAccount.account);
  expect(config.state.status).toBe("connected");
});

test("closing the window leaves the user disconnected, and able to try again", async () => {
  const { config, server, click } = setup();
  await shows("disconnected");
  baseAccount.onOpen.mockImplementationOnce(closeWindow);
  click();
  await shows("E_USER_REJECTED");
  expect(config.state.status).toBe("disconnected");
  expect(server.verify).not.toHaveBeenCalled();
  click();
  await shows("signed-in");
});
