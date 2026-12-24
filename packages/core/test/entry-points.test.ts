import { expect, test, vi } from "vite-plus/test";

test.each(["@cropskit/core", "@cropskit/core/config"])(
  "%s loads on a server without touching browser globals",
  async (entry) => {
    for (const name of ["window", "document", "localStorage", "sessionStorage", "indexedDB"])
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          throw new Error(`${name} was read during import`);
        },
      });
    vi.resetModules();

    await expect(import(entry)).resolves.toHaveProperty("VERSION", expect.stringMatching(/^\d+\./));
  },
);
