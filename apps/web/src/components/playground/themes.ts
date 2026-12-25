import {
  type AccentId,
  type CornersId,
  type Scheme,
  themeOf,
  type Variables,
} from "../../lib/sandbox/themes";

export type StyleId = "default" | "mono" | "win95" | "slop" | "command";

type Preset = {
  name: string;
  /** What the visitor can go on to change. A style without them brings a stylesheet of its own. */
  adjusts?: { accent: AccentId; corners: CornersId };
  neutrals?: Record<Scheme, Variables>;
};

/** Ink and paper, and nothing in between but the hints. */
const inkOn = (ink: string, paper: string, muted: string, hint: string): Variables => ({
  "--cropskit-popover": paper,
  "--cropskit-popover-foreground": ink,
  "--cropskit-border": ink,
  "--cropskit-muted": muted,
  "--cropskit-muted-foreground": hint,
});

export const STYLES: Record<StyleId, Preset> = {
  default: { name: "Default", adjusts: { accent: "violet", corners: "soft" } },
  mono: {
    name: "Monochrome",
    adjusts: { accent: "ink", corners: "sharp" },
    neutrals: {
      light: inkOn("#000000", "#ffffff", "#f0f0f0", "#4a4a4a"),
      dark: inkOn("#ffffff", "#000000", "#1f1f1f", "#bdbdbd"),
    },
  },
  win95: { name: "Win95" },
  slop: { name: "Slop" },
  command: { name: "Command" },
};

export type Look = { style: StyleId; accent: AccentId; corners: CornersId };

export const FIRST_LOOK: Look = { style: "default", accent: "violet", corners: "soft" };

/** Each style starts from its own accent and corners. */
export const lookOf = (style: StyleId, before: Look): Look => ({
  ...before,
  ...STYLES[style].adjusts,
  style,
});

export const isFixed = (style: StyleId): boolean => !STYLES[style].adjusts;

export const variablesOf = ({ style, accent, corners }: Look, scheme: Scheme): Variables =>
  isFixed(style)
    ? {}
    : { ...STYLES[style].neutrals?.[scheme], ...themeOf(accent, corners, scheme) };
