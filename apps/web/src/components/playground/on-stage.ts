import type { AppId, Source } from "./setups";
import { isEdgeCase, type StateId } from "./state-ids";

/** What the stage has for the visitor: a wallet with its button alone, or one state of the kit. */
export type Staging =
  | { view: "button"; source: Source }
  /** `count` is another one each time, because the visitor may ask for the same state again. */
  | { view: "state"; id: StateId; count: number };
export type StagedState = Extract<Staging, { view: "state" }>;

export const keyOf = (staging: Staging): string =>
  staging.view === "button" ? staging.source : `${staging.id}-${staging.count}`;

/** States run on wallets of the sandbox alone, and each edge case in an app of its own. */
export function appOf(staging: Staging): AppId {
  if (staging.view === "button") return staging.source;
  return isEdgeCase(staging.id) ? staging.id : "sandbox";
}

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
export function stateOn(stage: HTMLElement, state: StagedState): StateId {
  const { id: asked } = state;
  if (isEdgeCase(asked)) return asked;
  // By the page and not by the state of React, which is a step ahead of it while it renders.
  const isThere = stage.querySelector(`.pg-scene[data-staged="${keyOf(state)}"]`) !== null;
  if (!isThere) return asked;
  // The panel makes way for the dialog of the button.
  if (stage.querySelector(MODAL)) return "connect";
  const view = stage.querySelector<HTMLElement>(PANEL)?.dataset["view"];
  if (view === undefined || view === "loading") return asked;
  if (view === "qr") return "qr";
  return ["account", "receive", "network"].includes(view) ? "account" : "connect";
}
