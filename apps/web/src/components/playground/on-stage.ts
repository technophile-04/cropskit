import { isEdgeCase, type StateId } from "./state-ids";

/** A state for the stage. The visitor may ask for the same one again. */
export type StageRequest = { id: StateId; count: number };

/** What opens over the page, from the button. */
export type Surface = "modal" | "popover";

/** Where the button has the visitor connect, over the page. */
export const MODAL =
  '[data-slot="connect-modal"], dialog > .command-palette:not([data-view="account"])';
const POPOVER = '[data-slot="account-popover"], dialog > .command-palette[data-view="account"]';
const PANEL =
  '[data-slot="connect-panel"], [data-slot="account-panel"], .pg-scene > .command-palette';

/** What is open over the page, if anything. */
export function surfaceOn(stage: HTMLElement): Surface | undefined {
  if (stage.querySelector(MODAL)) return "modal";
  return stage.querySelector(POPOVER) ? "popover" : undefined;
}

/**
 * The state that is on the stage. That is the one that the visitor asked for until it is there, and
 * then wherever they go from it.
 */
export function stateOn(stage: HTMLElement, { id: asked, count }: StageRequest): StateId {
  if (isEdgeCase(asked)) return asked;
  // By the page and not by the state of React, which is a step ahead of it while it renders.
  const isThere = stage.querySelector(`.pg-scene[data-request="${count}"]`) !== null;
  if (!isThere) return asked;
  // The panel makes way for the dialog of the button.
  if (stage.querySelector(MODAL)) return "connect";
  const view = stage.querySelector<HTMLElement>(PANEL)?.dataset["view"];
  if (view === undefined || view === "loading") return asked;
  if (view === "qr") return "qr";
  return ["account", "receive", "network"].includes(view) ? "account" : "connect";
}
