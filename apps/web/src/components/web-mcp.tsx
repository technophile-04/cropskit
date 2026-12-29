import { useEffect } from "react";
import { offerTools } from "../lib/web-mcp";

/** Offers the docs to an agent in the browser, for as long as the site is open. */
export function WebMcp(): null {
  useEffect(() => {
    const controller = new AbortController();
    offerTools(controller.signal);
    return () => controller.abort();
  }, []);
  return null;
}
