import { useSyncExternalStore } from "react";
import type { Scheme } from "./themes";

function watchPage(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}
/** Whether the page is light or dark. The server cannot know, and says light. */
export const usePageScheme = (): Scheme =>
  useSyncExternalStore(
    watchPage,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    () => "light",
  );
