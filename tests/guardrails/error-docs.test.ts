import { resolve } from "node:path";
import { CropsKitError, ERROR_CODES } from "@cropskit/core";
import { expect, test } from "vite-plus/test";

const errors = ERROR_CODES.map((code) => new CropsKitError(code));

test.each(errors)("$code explains itself", ({ message, remediation, docsUrl, code }) => {
  expect(message).toMatch(/\.$/);
  expect(remediation).toMatch(/\.$/);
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
