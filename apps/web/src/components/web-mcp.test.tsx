import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { WebMcp } from "./web-mcp";

afterEach(() => {
  delete window.toolManager;
  vi.restoreAllMocks();
});

test("takes its tools back when it goes, and never offers one twice", async () => {
  const warn = vi.spyOn(console, "warn");
  const names: string[] = [];
  const calls = { registered: 0, aborted: 0 };
  window.toolManager = {
    registerTool: async (tool, { signal }) => {
      calls.registered += 1;
      const name = "name" in tool ? String(tool.name) : "";
      if (names.includes(name)) throw new Error("registered twice");
      names.push(name);
      signal.addEventListener("abort", () => {
        calls.aborted += 1;
        names.splice(names.indexOf(name), 1);
      });
    },
  };
  const root = createRoot(document.createElement("div"));
  root.render(
    <StrictMode>
      <WebMcp />
    </StrictMode>,
  );
  // Strict Mode mounts it, takes it away, and mounts it again.
  await expect.poll(() => calls).toEqual({ registered: 4, aborted: 2 });
  expect(names).toEqual(["search_cropskit_docs", "read_cropskit_doc"]);

  root.unmount();
  await expect.poll(() => calls).toEqual({ registered: 4, aborted: 4 });
  expect(names).toEqual([]);
  expect(warn).not.toHaveBeenCalled();
});
