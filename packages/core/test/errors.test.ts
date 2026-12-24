import {
  ConnectorNotConnectedError,
  ConnectorNotFoundError,
  ConnectorUnavailableReconnectingError,
  ProviderNotFoundError,
} from "@wagmi/core";
import { CropsKitError, normalizeError } from "@cropskit/core";
import {
  AtomicityNotSupportedError,
  AtomicReadyWalletRejectedUpgradeError,
  MethodNotFoundRpcError,
  ResourceUnavailableRpcError,
  SwitchChainError,
  TimeoutError,
  UnknownRpcError,
  UserRejectedRequestError,
} from "viem";
import { describe, expect, test, vi } from "vite-plus/test";

/** What a wallet itself throws: a plain error carrying an EIP-1193 or JSON-RPC code. */
const walletError = (code: number) => Object.assign(new Error("From the wallet."), { code });

describe("CropsKitError", () => {
  test("tells the reader what happened, how to fix it and where to read more", () => {
    const error = new CropsKitError("E_USER_REJECTED");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CropsKitError");
    expect(error.code).toBe("E_USER_REJECTED");
    expect(error.message).not.toBe("");
    expect(error.remediation).not.toBe("");
    expect(error.docsUrl).toMatch(/^https:\/\/.+\/errors\.md#e_user_rejected$/);
  });

  test("keeps the original error as its cause", () => {
    const cause = walletError(4001);
    expect(new CropsKitError("E_USER_REJECTED", { cause }).cause).toBe(cause);
    expect(new CropsKitError("E_USER_REJECTED")).not.toHaveProperty("cause");
  });

  test("survives JSON.stringify with its cause, even when the cause itself cannot", () => {
    const circular: Error & { self?: unknown } = new Error("Loops.");
    circular.self = circular;

    const json = JSON.parse(
      JSON.stringify(new CropsKitError("E_CONNECT_TIMEOUT", { cause: circular })),
    );

    expect(json).toEqual({
      name: "CropsKitError",
      code: "E_CONNECT_TIMEOUT",
      message: expect.any(String),
      remediation: expect.any(String),
      docsUrl: expect.stringContaining("#e_connect_timeout"),
      cause: "Error: Loops.",
    });
  });
});

describe("normalizeError", () => {
  test.each([
    ["a wallet's 4001", walletError(4001), "E_USER_REJECTED"],
    ["a wallet's -32002", walletError(-32002), "E_WALLET_LOCKED"],
    ["a wallet's 4902", walletError(4902), "E_UNSUPPORTED_CHAIN"],
    ["a wallet's 4901", walletError(4901), "E_UNSUPPORTED_CHAIN"],
    ["a wallet's 4900", walletError(4900), "E_PROVIDER_UNAVAILABLE"],
    ["EIP-1193's unsupported method", walletError(4200), "E_METHOD_UNSUPPORTED"],
    ["JSON-RPC's unknown method", walletError(-32601), "E_METHOD_UNSUPPORTED"],
    ["EIP-1474's unsupported method", walletError(-32004), "E_METHOD_UNSUPPORTED"],
    ["EIP-5792's unsupported chain", walletError(5710), "E_UNSUPPORTED_CHAIN"],
    ["EIP-5792's rejected upgrade", walletError(5750), "E_UPGRADE_REJECTED"],
    ["EIP-5792's missing atomicity", walletError(5760), "E_ATOMIC_UNSUPPORTED"],
    [
      "viem's rejected upgrade",
      new AtomicReadyWalletRejectedUpgradeError(new Error("No.")),
      "E_UPGRADE_REJECTED",
    ],
    [
      "viem's missing atomicity",
      new AtomicityNotSupportedError(new Error("No.")),
      "E_ATOMIC_UNSUPPORTED",
    ],
    [
      "viem's unknown method",
      new MethodNotFoundRpcError(new Error("No."), { method: "wallet_sendCalls" }),
      "E_METHOD_UNSUPPORTED",
    ],
    ["wagmi's missing connection", new ConnectorNotConnectedError(), "E_SESSION_EXPIRED"],
    [
      "viem's rejection",
      new UserRejectedRequestError(new Error("User rejected.")),
      "E_USER_REJECTED",
    ],
    [
      "viem's pending request",
      new ResourceUnavailableRpcError(new Error("Already pending.")),
      "E_WALLET_LOCKED",
    ],
    [
      "viem's timeout",
      new TimeoutError({ body: {}, url: "http://localhost" }),
      "E_CONNECT_TIMEOUT",
    ],
    ["wagmi's missing provider", new ProviderNotFoundError(), "E_PROVIDER_UNAVAILABLE"],
    ["wagmi's missing connector", new ConnectorNotFoundError(), "E_CONNECTOR_NOT_FOUND"],
    [
      "wagmi's unavailable connector",
      new ConnectorUnavailableReconnectingError({ connector: { name: "Late" } }),
      "E_SESSION_RESTORE_FAILED",
    ],
    ["an abort", AbortSignal.abort().reason, "E_USER_REJECTED"],
    ["an expired AbortSignal", new DOMException("Too slow.", "TimeoutError"), "E_CONNECT_TIMEOUT"],
    ["an unknown error", new Error("Boom."), "E_INTERNAL"],
    ["a thrown string", "boom", "E_INTERNAL"],
    ["nothing at all", undefined, "E_INTERNAL"],
  ])("maps %s", (_, thrown, code) => {
    const error = normalizeError(thrown);
    expect(error).toBeInstanceOf(CropsKitError);
    expect(error.code).toBe(code);
    expect(error.cause).toBe(thrown);
  });

  test("finds the wallet's reason under the wrappers libraries add", () => {
    const wrapped = new SwitchChainError(new UnknownRpcError(walletError(4001)));
    expect(normalizeError(wrapped).code).toBe("E_USER_REJECTED");
  });

  test("keeps what was being tried when the wallet only says that it lacks the method", () => {
    const wrapped = new SwitchChainError(new UnknownRpcError(walletError(4200)));
    expect(normalizeError(wrapped).code).toBe("E_UNSUPPORTED_CHAIN");
  });

  test("finds the reason MetaMask Mobile nests under data.originalError", () => {
    const nested = Object.assign(walletError(-32603), { data: { originalError: { code: 4902 } } });
    expect(normalizeError(nested).code).toBe("E_UNSUPPORTED_CHAIN");
  });

  test("returns a CropsKitError unchanged, however deep it is", () => {
    const original = new CropsKitError("E_PAIRING_EXPIRED", { cause: walletError(4001) });
    expect(normalizeError(original)).toBe(original);
    expect(normalizeError(new UnknownRpcError(original))).toBe(original);
  });

  test("recognises a CropsKitError from another installed copy of the package", async () => {
    vi.resetModules();
    const other = await import("@cropskit/core");
    expect(other.CropsKitError).not.toBe(CropsKitError);
    const foreign = new other.CropsKitError("E_PAIRING_EXPIRED");
    expect(normalizeError(foreign)).toBe(foreign);
  });

  test("terminates on a cause that points back to itself", () => {
    const loop = new Error("Loop.");
    loop.cause = loop;
    expect(normalizeError(loop).code).toBe("E_INTERNAL");
  });
});
