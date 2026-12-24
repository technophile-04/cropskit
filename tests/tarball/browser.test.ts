import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { expect, test } from "vite-plus/test";
import { serveStatic, visit } from "./browser.ts";

test("a visit hears of everything that a page sends out while it loads, and lets nothing through", async ({
  onTestFinished,
}) => {
  const dir = await mkdtemp(join(tmpdir(), "cropskit-visit-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  // Somebody else's server, which must never hear of the visitor.
  let heard = 0;
  const count = (): void => void (heard += 1);
  const other = createServer((_request, response) => {
    count();
    response.end();
  }).on("upgrade", (_request, socket) => {
    count();
    socket.destroy();
  });
  onTestFinished(() => void other.close());
  const elsewhere = await new Promise<string>((ready) =>
    other.listen(0, "127.0.0.1", () => {
      const address = other.address();
      ready(typeof address === "object" ? `127.0.0.1:${address?.port}` : "");
    }),
  );
  await writeFile(
    join(dir, "index.html"),
    `<script>new WebSocket("ws://${elsewhere}/socket"); fetch("http://${elsewhere}/ping").catch(() => {});</script>`,
  );
  const browser = await chromium.launch();
  onTestFinished(() => browser.close());
  const url = await serveStatic(dir, onTestFinished);
  const { page, complaints } = await visit(browser, url, "", onTestFinished);
  await page.waitForTimeout(500);
  expect(complaints).toEqual(
    expect.arrayContaining([
      `socket to ws://${elsewhere}/socket`,
      `request to http://${elsewhere}/ping`,
    ]),
  );
  expect(heard).toBe(0);
});
