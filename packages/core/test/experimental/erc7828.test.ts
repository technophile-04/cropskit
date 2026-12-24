import {
  decodeInteropAddress,
  encodeInteropAddress,
  formatInteropAddress,
  getInteropChecksum,
  parseInteropAddress,
} from "@cropskit/core/experimental/erc7828";
import type { Hex } from "viem";
import { describe, expect, test } from "vite-plus/test";

// The examples of ERC-7828 and ERC-7930.
const ENS_DAO = "0xFe89cc7aBB2C4183683ab71653C4cdc9B02D44b7";
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const NAMES = [
  { address: ENS_DAO, chain: 1, name: `${ENS_DAO}@eip155:1#80B12379` },
  { address: VITALIK, chain: 1, name: `${VITALIK}@eip155:1#4CA88C9C` },
  { address: "alice.eth", chain: 1, name: "alice.eth@eip155:1" },
  { address: "wallet.ensdao.eth", chain: "ethereum", name: "wallet.ensdao.eth@ethereum" },
  { address: VITALIK, chain: "base", name: `${VITALIK}@base` },
] as const;

describe("ERC-7828 names", () => {
  test.each(NAMES)("writes and reads $name", ({ address, chain, name }) => {
    expect(formatInteropAddress({ address, chain })).toBe(name);
    expect(parseInteropAddress(name)).toEqual({
      status: "valid",
      address,
      ...(typeof chain === "number" ? { chain: `eip155:${chain}`, chainId: chain } : { chain }),
    });
  });

  test("works without a checksum, and writes addresses the way EIP-55 does", () => {
    expect(parseInteropAddress(`${ENS_DAO}@eip155:1`)).toMatchObject({ status: "valid" });
    expect(formatInteropAddress({ address: ENS_DAO.toLowerCase(), chain: 1 })).toBe(NAMES[0].name);
  });

  test("keeps names with characters that the format has no room for", () => {
    const name = formatInteropAddress({ address: "🦊.eth", chain: "base" });
    expect(name).toBe("%F0%9F%A6%8A.eth@base");
    expect(parseInteropAddress(name)).toMatchObject({ address: "🦊.eth" });
  });

  test.each([
    ["another chain", `${ENS_DAO}@eip155:10#80B12379`],
    ["another address", `${VITALIK}@eip155:1#80B12379`],
    ["another letter case", `${ENS_DAO.replace("Fe", "fE")}@eip155:1`],
    ["another letter case, behind a label", `${ENS_DAO.replace("Fe", "fE")}@base`],
  ])("notices %s than the checksum is for", (_, name) => {
    expect(parseInteropAddress(name)).toEqual({ status: "wrong-checksum" });
  });

  test("hands over a checksum that it cannot check yet", () => {
    const parsed = parseInteropAddress(`${ENS_DAO}@ethereum#80B12379`);
    expect(parsed).toMatchObject({ status: "valid", uncheckedChecksum: "80B12379" });
    expect(getInteropChecksum({ address: ENS_DAO, chainId: 1 })).toBe("80B12379");
    expect(parseInteropAddress("alice.eth@eip155:1#80B12379")).toMatchObject({
      uncheckedChecksum: "80B12379",
    });
  });

  test("reads addresses of other kinds of chains without judging them", () => {
    const address = "bc1qwz2lhc40s8ty3l5jg3plpve3y3l82x9l42q7fk";
    expect(parseInteropAddress(`${address}@bitcoin#597D21A1`)).toEqual({
      status: "valid",
      address,
      chain: "bitcoin",
      uncheckedChecksum: "597D21A1",
    });
  });

  test.each([
    "",
    "alice.eth",
    "@eip155:1",
    "alice.eth@",
    "alice.eth@eip155:1#80b12379",
    "alice.eth@eip155:1#80B1",
    "alice.eth@eip155:0x1",
    "alice.eth@eip155:01",
    "alice.eth@eip155:99999999999999999999",
    "alice@example.com@eip155:1",
    `${ENS_DAO.slice(0, -1)}@eip155:1`,
    " alice.eth@eip155:1",
    "аlice.eth@eip155:1",
    "%E0%A4%A.eth@eip155:1",
  ])("refuses %j", (text) => {
    expect(parseInteropAddress(text)).toEqual({ status: "malformed" });
  });
});

describe("ERC-7930 bytes", () => {
  test.each<[Hex, Parameters<typeof encodeInteropAddress>[0]]>([
    ["0x00010000010114d8da6bf26964af9d7eed9e03e53415d37aa96045", { address: VITALIK, chainId: 1 }],
    ["0x000100000014d8da6bf26964af9d7eed9e03e53415d37aa96045", { address: VITALIK }],
    ["0x00010000010100", { chainId: 1 }],
    ["0x00010000010a00", { chainId: 10 }],
    ["0x0001000002210500", { chainId: 8453 }],
  ])("encodes and decodes %s", (data, target) => {
    expect(encodeInteropAddress(target)).toBe(data);
    expect(decodeInteropAddress(data)).toEqual({ status: "valid", ...target });
  });

  test.each<[string, Hex]>([
    ["a Solana address", "0x00010002010114d8da6bf26964af9d7eed9e03e53415d37aa96045"],
    ["a later version", "0x00020000010100"],
    ["a chain id that JavaScript cannot count to", "0x0001000008200000000000000100"],
  ])("says that it does not know %s", (_, data) => {
    expect(decodeInteropAddress(data).status).toBe("unsupported");
  });

  test.each<[string, Hex]>([
    ["nothing", "0x"],
    ["neither address nor chain", "0x000100000000"],
    ["a chain that is cut off", "0x00010000020100"],
    ["an address that is cut off", "0x00010000010114d8da6b"],
    ["bytes after the end", "0x0001000001010000"],
    ["an address of another length", "0x0001000001010401020304"],
    ["a chain with a leading zero", "0x0001000002000100"],
    ["half a byte", "0x000100000101000"],
  ])("refuses %s", (_, data) => {
    expect(decodeInteropAddress(data)).toEqual({ status: "malformed" });
  });
});
