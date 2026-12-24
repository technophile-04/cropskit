import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CropsKitError, ERROR_CODES } from "@cropskit/core";
import { expect, test } from "vite-plus/test";

const errors = ERROR_CODES.map((code) => new CropsKitError(code));

test.each(errors)("$code explains itself", ({ message, remediation, docsUrl, code }) => {
  expect(message).toMatch(/\.$/);
  expect(remediation).toMatch(/\.$/);
  // Core serves every pairing protocol. What is special about one belongs in the guide of its package.
  expect(remediation).not.toMatch(/walletconnect|reown|dashboard\./i);
  // GitHub makes this anchor out of the heading `## E_CODE`.
  expect(new URL(docsUrl).hash).toBe(`#${code.toLowerCase()}`);
});

test("docs/errors.md matches the catalog (run `pnpm test error-docs -u` to regenerate it)", async () => {
  const sections = errors.map(
    ({ code, message, remediation }) =>
      `## ${code}\n\n${message}\n\n**What to do:** ${remediation}\n`,
  );
  const page = `# cropskit errors

<!-- Generated from packages/core/src/errors.ts by tests/guardrails/error-docs.test.ts. -->

Everything cropskit throws or reports is a \`CropsKitError\` with one of the codes below. Pass errors from \`wagmi\`, \`viem\` or a wallet through \`normalizeError\` to get one.

${sections.join("\n")}`;
  await expect(page).toMatchFileSnapshot(
    resolve(import.meta.dirname, "../../packages/core/docs/errors.md"),
  );
});

const repo = resolve(import.meta.dirname, "../..");

/** The commands have codes of their own, which no app ever sees. */
const CLI_CODES = [
  ...readFileSync(resolve(repo, "packages/cli/src/failure.ts"), "utf8").matchAll(/"(E_\w+)"/g),
].map(([, code = ""]) => code);

/** Codes a document mentions that do not exist. */
const unknownCodes = (text: string): string[] => {
  const known = new Set<string>([...ERROR_CODES, ...CLI_CODES]);
  return [...text.matchAll(/\bE_[A-Z][A-Z_]*\b/g)]
    .map(([code]) => code)
    .filter((code) => !known.has(code));
};

test("notices an error code that does not exist", () => {
  expect(unknownCodes("Expect `E_USER_REJECTED` or `E_USER_DECLINED`.")).toEqual([
    "E_USER_DECLINED",
  ]);
});

test.each(globSync("packages/*/AGENTS.md", { cwd: repo }))(
  "%s names only real error codes",
  (guide) => {
    expect(unknownCodes(readFileSync(resolve(repo, guide), "utf8"))).toEqual([]);
  },
);
