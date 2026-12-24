import type { Config, Connector } from "@wagmi/core";
import {
  type ConnectAttempt,
  type ConnectEvent,
  CropsKitError,
  type CropsKitErrorCode,
  getWalletMeta,
  normalizeError,
  projectWalletState,
  restoreSession,
  transition,
  wallet,
  type WalletMeta,
  type WalletState,
} from "@cropskit/core";
import { sendAtomicCalls } from "@cropskit/core/capabilities";
import { mockWallet } from "@cropskit/testing";
import { type Address, type Chain, parseAbi } from "viem";
import { describe, expectTypeOf, test } from "vite-plus/test";

// `pnpm check` is what enforces these: the assertions are types, and do nothing at runtime.

describe("WalletState", () => {
  test("is exactly the four states of the spec", () => {
    expectTypeOf<WalletState>().toEqualTypeOf<
      | { status: "loading" }
      | { status: "disconnected" }
      | { status: "connected"; address: Address; connector: Connector; chain: Chain }
      | { status: "unsupported-chain"; address: Address; connector: Connector; chainId: number }
    >();
    expectTypeOf(projectWalletState).returns.toEqualTypeOf<WalletState>();
  });

  test("offers an address only once status says there is one", () => {
    // @ts-expect-error -- the state has to be narrowed first
    expectTypeOf<WalletState>().toHaveProperty("address");
    expectTypeOf<Extract<WalletState, { status: "connected" }>["chain"]>().toEqualTypeOf<Chain>();
  });

  test("cannot express a connected wallet without a chain", () => {
    expectTypeOf<{
      status: "connected";
      address: Address;
      connector: Connector;
    }>().not.toExtend<WalletState>();
  });
});

describe("ConnectAttempt", () => {
  test("is exactly the three states of the spec", () => {
    expectTypeOf<ConnectAttempt>().toEqualTypeOf<
      | { status: "idle" }
      | {
          status: "pending";
          attemptId: string;
          connector: Connector;
          uri?: string;
          delayed: boolean;
        }
      | { status: "failed"; attemptId: string; connector: Connector; error: CropsKitError }
    >();
  });

  test("cannot be pending without a wallet, or have an undefined URI", () => {
    expectTypeOf<{
      status: "pending";
      attemptId: string;
      delayed: boolean;
    }>().not.toExtend<ConnectAttempt>();
    expectTypeOf<{
      status: "pending";
      attemptId: string;
      connector: Connector;
      uri: undefined;
      delayed: boolean;
    }>().not.toExtend<ConnectAttempt>();
  });

  test("changes only through events that name the attempt they report on", () => {
    expectTypeOf(transition).parameters.toEqualTypeOf<[ConnectAttempt, ConnectEvent]>();
    expectTypeOf<{ type: "succeeded" }>().not.toExtend<ConnectEvent>();
    expectTypeOf<{
      type: "failed";
      attemptId: string;
      error: Error;
    }>().not.toExtend<ConnectEvent>();
  });
});

describe("CropsKitError", () => {
  test("has a closed set of codes", () => {
    expectTypeOf(normalizeError).returns.toEqualTypeOf<CropsKitError>();
    expectTypeOf<CropsKitError["code"]>().toEqualTypeOf<CropsKitErrorCode>();
    expectTypeOf<string>().not.toExtend<CropsKitErrorCode>();
    expectTypeOf(CropsKitError).toBeConstructibleWith("E_USER_REJECTED");
    // @ts-expect-error -- unknown codes have no message or remediation
    expectTypeOf(CropsKitError).toBeConstructibleWith("E_MADE_UP");
  });
});

describe("wallet()", () => {
  test("takes exactly the three metadata fields", () => {
    expectTypeOf<keyof WalletMeta>().toEqualTypeOf<"presents" | "group" | "listed">();
    // @ts-expect-error -- capabilities are probed at runtime, never declared
    wallet(mockWallet(), { supportsBatching: true });
    // @ts-expect-error -- not a way of presenting
    wallet(mockWallet(), { presents: "popup" });
  });

  test("keeps the connector's own type, and accepts any group", () => {
    const mock = mockWallet();
    expectTypeOf(wallet(mock, { group: "passkey" })).toEqualTypeOf<typeof mock>();
  });

  test("always resolves how a wallet presents and whether it is listed", () => {
    expectTypeOf(getWalletMeta).returns.toHaveProperty("listed").toEqualTypeOf<boolean>();
    expectTypeOf(getWalletMeta)
      .returns.toHaveProperty("presents")
      .toEqualTypeOf<"inline" | "external">();
  });
});

test("restoreSession reports failures as CropsKitErrors", () => {
  expectTypeOf(restoreSession)
    .returns.resolves.toHaveProperty("failures")
    .toEqualTypeOf<readonly { connector: Connector; error: CropsKitError }[]>();
});

test("sendAtomicCalls checks contract calls against their ABI, and cannot be made optional", () => {
  const abi = parseAbi(["function transfer(address to, uint256 amount)"]);
  const to = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
  type Send = (config: Config) => Promise<{ id: string }>;
  expectTypeOf((config: Config) =>
    sendAtomicCalls(config, { calls: [{ to, abi, functionName: "transfer", args: [to, 1n] }] }),
  ).toExtend<Send>();
  expectTypeOf((config: Config) =>
    // @ts-expect-error -- the ABI has no such function
    sendAtomicCalls(config, { calls: [{ to, abi, functionName: "transferAll" }] }),
  ).toExtend<Send>();
  expectTypeOf((config: Config) =>
    // @ts-expect-error -- atomicity is the point
    sendAtomicCalls(config, { calls: [{ to }], forceAtomic: false }),
  ).toExtend<Send>();
});
