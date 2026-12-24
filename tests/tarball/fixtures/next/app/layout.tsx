import { CropsKitSession } from "@cropskit/react";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { cookieToInitialState } from "wagmi";
import { Providers } from "./providers";
import { createAppConfig } from "./wagmi";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialState = cookieToInitialState(createAppConfig(), (await headers()).get("cookie"));
  return (
    <html lang="en">
      <body>
        <Providers initialState={initialState}>
          <CropsKitSession />
          {children}
        </Providers>
      </body>
    </html>
  );
}
