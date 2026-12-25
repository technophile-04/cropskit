/** Each `data-slot` that `reference/ui/styles` promises, in its order. A guardrail compares the two. */
export const SLOTS = [
  "connect-button",
  "connect-modal",
  "connect-panel",
  "siwe-modal",
  "account-popover",
  "account-panel",
  "network-switcher",
  "header",
  "title",
  "view",
  "label",
  "notice",
  "exits",
  "account-actions",
  "wallet-option",
  "pairing-option",
  "mobile-link",
  "show-links",
  "network-button",
  "switch",
  "refresh",
  "retry",
  "sign-in",
  "back",
  "close",
  "disconnect",
  "wallet-icon",
  "avatar",
  "portrait",
  "pairing-qr",
  "progress",
] as const;
export type SlotName = (typeof SLOTS)[number];

/** The surfaces of the kit, and what `reference/ui/styles` lets a stylesheet or a spec read off each. */
const SURFACES: Record<string, readonly string[]> = {
  "connect-button": ["data-state"],
  "connect-modal": ["data-state", "data-view", "data-error-code"],
  "connect-panel": ["data-state", "data-view", "data-error-code"],
  "account-popover": ["data-view"],
  "account-panel": ["data-view"],
  "network-switcher": ["data-state", "data-network-status"],
};

/** What changes when a surface does. Pass it to `useStage`. */
export const CONTRACT = ["data-state", "data-view", "data-error-code", "data-network-status"];

/** A selector for each surface inside `root`, as it is right now. One per line. */
export const surfacesIn = (root: HTMLElement): string =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-cropskit][data-slot]"))
    .flatMap((element) => {
      const slot = element.dataset.slot ?? "";
      const attributes = SURFACES[slot];
      if (!attributes) return [];
      const values = attributes.flatMap((name) => {
        const value = element.getAttribute(name);
        return value === null ? [] : `[${name}="${value}"]`;
      });
      return `[data-slot="${slot}"]${values.join("")}`;
    })
    .join("\n");
