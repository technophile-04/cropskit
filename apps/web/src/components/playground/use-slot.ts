import { type RefObject, useCallback, useSyncExternalStore } from "react";

/** The last element inside `root` that matches, for as long as there is one. By the DOM contract of the kit. */
export function useSlot(root: RefObject<HTMLElement | null>, selector: string): Element | null {
  return useSyncExternalStore(
    useCallback(
      (onChange) => {
        if (!root.current) return () => undefined;
        const observer = new MutationObserver(onChange);
        observer.observe(root.current, {
          subtree: true,
          childList: true,
          attributeFilter: ["data-view"],
        });
        return () => observer.disconnect();
      },
      [root],
    ),
    // Dialogs come last in the page, and are in front.
    () => Array.from(root.current?.querySelectorAll(selector) ?? []).at(-1) ?? null,
    () => null,
  );
}
