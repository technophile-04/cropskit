import { expect, onTestFinished, test, vi } from "vite-plus/test";
import { serveRegistry } from "../tarball/npm-registry.ts";
import { scratchDir } from "./scratch.ts";

const cacheDir = (): string | undefined => process.env["pnpm_config_cache_dir"];

test.each([undefined, "/the/cache/of/the/user"])(
  "keeps pnpm out of the cache %s only while it runs",
  async (before) => {
    vi.stubEnv("pnpm_config_cache_dir", before);
    onTestFinished(() => void vi.unstubAllEnvs());
    const registry = await serveRegistry(scratchDir());
    expect(cacheDir()).toMatch(/cropskit-pnpm-cache$/);
    registry.close();
    expect(cacheDir()).toBe(before);
  },
);

test("gives the cache back when it cannot start", async () => {
  vi.stubEnv("pnpm_config_cache_dir", "/the/cache/of/the/user");
  onTestFinished(() => void vi.unstubAllEnvs());
  const broken = scratchDir({ "cropskit-core.tgz": "not a tarball" });
  await expect(serveRegistry(broken)).rejects.toThrow("tar");
  expect(cacheDir()).toBe("/the/cache/of/the/user");
});
