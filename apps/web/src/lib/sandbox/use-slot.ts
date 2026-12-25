import { type RefObject, useCallback, useSyncExternalStore } from "react";

type Root = RefObject<HTMLElement | null>;

/** The last element inside `root` that matches, for as long as there is one. By the DOM contract of the kit. */
export const useSlot = (root: Root, selector: string): Element | null =>
  useStage(root, (element) => lastIn(element, selector)) ?? null;

const VIEW = ["data-view"];

/** What `read` makes of the elements inside `root`, now and after each change. */
export function useStage<Value extends Element | string | null | undefined>(
  root: Root,
  read: (root: HTMLElement) => Value,
  /** What it reads besides the elements. Has to stay the same array. */
  attributes = VIEW,
): Value | undefined {
  return useSyncExternalStore(
    useCallback(
      (onChange) => {
        if (!root.current) return () => undefined;
        const observer = new MutationObserver(onChange);
        observer.observe(root.current, {
          subtree: true,
          childList: true,
          attributeFilter: attributes,
        });
        return () => observer.disconnect();
      },
      [root, attributes],
    ),
    () => (root.current ? read(root.current) : undefined),
    () => undefined,
  );
}

/** Dialogs come last in the page, and are in front. */
const lastIn = (root: HTMLElement, selector: string): Element | null =>
  Array.from(root.querySelectorAll(selector)).at(-1) ?? null;
