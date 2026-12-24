"use client";

import { VERSION } from "@cropskit/core";

export function ClientVersion() {
  return <p data-client-version={VERSION} />;
}
