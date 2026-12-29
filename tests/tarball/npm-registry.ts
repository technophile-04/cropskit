import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { repo, run } from "./pack.ts";

export type Registry = { url: string; close: () => void };

/** Keeps what pnpm notes about our registry out of the user's own cache. Returns how to undo that. */
function useOwnCache(): () => void {
  const before = process.env["pnpm_config_cache_dir"];
  process.env["pnpm_config_cache_dir"] = join(repo, "node_modules/.cache/cropskit-pnpm-cache");
  return () => {
    if (before === undefined) delete process.env["pnpm_config_cache_dir"];
    else process.env["pnpm_config_cache_dir"] = before;
  };
}

/**
 * An npm registry with the packed tarballs of a directory, so that apps get those and not a release
 * from npm. They use it for the `@cropskit` scope only, and npm for the rest. Until it is closed,
 * every pnpm that this process starts has a cache of its own.
 */
export async function serveRegistry(directory: string): Promise<Registry> {
  const restoreCache = useOwnCache();
  try {
    const { url, close } = await serve(directory);
    return {
      url,
      close: () => {
        restoreCache();
        close();
      },
    };
  } catch (error) {
    restoreCache();
    throw error;
  }
}

async function serve(directory: string): Promise<Registry> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".tgz"));
  const packages = await Promise.all(
    files.map(async (file) => {
      const path = join(directory, file);
      const [{ stdout }, body] = await Promise.all([
        run("tar", ["-xzOf", path, "package/package.json"]),
        readFile(path),
      ]);
      const manifest: { name: string; version: string } = JSON.parse(stdout);
      return { file, manifest, body };
    }),
  );

  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url ?? "").slice(1);
    const tarball = packages.find(({ file }) => file === path);
    const found = packages.find(({ manifest }) => manifest.name === path);
    if (tarball) {
      response.end(tarball.body);
      return;
    }
    if (!found) {
      response.writeHead(404).end("{}");
      return;
    }
    const { file, manifest, body } = found;
    const { name, version } = manifest;
    const dist = {
      tarball: `http://${request.headers.host}/${file}`,
      integrity: `sha512-${createHash("sha512").update(body).digest("base64")}`,
    };
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({
        name,
        "dist-tags": { latest: version },
        // Old enough for package managers that wait before they trust a new version.
        time: { [version]: "2026-01-01T00:00:00.000Z" },
        versions: { [version]: { ...manifest, dist } },
      }),
    );
  }).listen(0, "127.0.0.1");
  await new Promise<void>((ready, fail) => {
    server.once("listening", ready);
    server.once("error", fail);
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a string only for UNIX sockets.
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/`, close: () => void server.close() };
}
