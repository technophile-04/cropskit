import { onTestFinished, vi } from "vite-plus/test";

/** Has the page believe it runs on an iPhone. */
export function pretendIphone(): void {
  const agent = vi
    .spyOn(navigator, "userAgent", "get")
    .mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)");
  onTestFinished(() => agent.mockRestore());
}
