import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { useState } from "react";
import { cookieToInitialState, WagmiProvider } from "wagmi";
import { createAppConfig } from "../wagmi";

const readCookies = createServerFn({ method: "GET" }).handler(() => getRequestHeader("cookie"));

export const Route = createRootRoute({
  loader: () => readCookies(),
  component: Root,
});

function Root() {
  const cookies = Route.useLoaderData();
  const [config] = useState(createAppConfig);
  const [queryClient] = useState(() => new QueryClient());
  const [initialState] = useState(() => cookieToInitialState(config, cookies));
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <WagmiProvider config={config} initialState={initialState} reconnectOnMount={false}>
          <QueryClientProvider client={queryClient}>
            <Outlet />
          </QueryClientProvider>
        </WagmiProvider>
        <Scripts />
      </body>
    </html>
  );
}
