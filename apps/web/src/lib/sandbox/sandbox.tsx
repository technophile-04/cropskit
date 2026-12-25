import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { type Config, WagmiProvider } from "wagmi";

export type SandboxApp = {
  config: Config;
  /** Takes its wallets off the page again. */
  dispose?: () => void;
};

type SandboxProps<App> = {
  /** Has to stay the same function. To start over with another app, change the `key`. */
  create: () => App;
  children: (app: App) => ReactNode;
};

/**
 * A `wagmi` app of its own, for as long as this is on the page. Everything inside connects to its
 * wallets, and nothing outside of it notices.
 */
export function Sandbox<App extends SandboxApp>(props: SandboxProps<App>): ReactNode {
  const { create, children } = props;
  const [queryClient] = useState(() => new QueryClient());
  const [app, setApp] = useState<App>();
  // Not while rendering: React may start a render over, and a wallet that nobody disposes of stays on
  // the page, where it keeps the next one from being heard.
  useEffect(() => {
    const next = create();
    setApp(next);
    return () => {
      next.dispose?.();
      // Or `wagmi` goes on to subscribe a config that nobody uses to each extension that turns up.
      // oxlint-disable-next-line no-underscore-dangle -- it has no public way to stop.
      next.config._internal.mipd?.destroy();
    };
  }, [create]);
  return (
    app && (
      <WagmiProvider config={app.config} reconnectOnMount={false}>
        <QueryClientProvider client={queryClient}>{children(app)}</QueryClientProvider>
      </WagmiProvider>
    )
  );
}
