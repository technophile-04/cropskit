import type { CoreEnv } from "./env.ts";

/** The real environment. The only module in core that may touch ambient globals. */
export const browserEnv: CoreEnv = {
  schedule(run, ms) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
