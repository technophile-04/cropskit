import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { createBrowser, createPhone, unique } from "./browser.ts";

/** Runs the real SDK, on both ends, over an in-memory relay. */
runAdapterConformanceSuite("walletConnectWallet", (scenario) => {
  const phone = createPhone(scenario === "cancels" ? "decline" : "approve");
  const browser = createBrowser(phone);
  let loads = 0;
  browser.use(async () => {
    loads += 1;
    // After the reload, storage takes longer to answer than the app is willing to wait.
    if (scenario === "never-restores" && loads === 2)
      await new Promise((resolve) => setTimeout(resolve, 300));
  });
  return {
    // Clients are shared per project id, so a new one is what makes this a new page.
    connector: (config) =>
      browser.watched(walletConnectWallet({ projectId: unique("project") }))(config),
    promptCount: () => phone.prompts,
    endSession: () => phone.endSession(),
  };
});
