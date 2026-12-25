export type Scheme = "light" | "dark";
export type StyleId = "default" | "mono" | "win95" | "slop" | "command";
export type AccentId = "violet" | "jade" | "blue" | "amber" | "rose" | "ink";
export type CornersId = "sharp" | "soft" | "round";

type Accent = { name: string } & Record<Scheme, { primary: string; foreground: string }>;

export const ACCENTS: Record<AccentId, Accent> = {
  violet: {
    name: "Violet",
    light: { primary: "#5549e9", foreground: "#ffffff" },
    dark: { primary: "#a9a2ff", foreground: "#14141e" },
  },
  jade: {
    name: "Jade",
    light: { primary: "#096450", foreground: "#ffffff" },
    dark: { primary: "#73e1bf", foreground: "#092d27" },
  },
  blue: {
    name: "Blue",
    light: { primary: "#0b5cc0", foreground: "#ffffff" },
    dark: { primary: "#82c3ff", foreground: "#06213d" },
  },
  amber: {
    name: "Amber",
    light: { primary: "#8a4b00", foreground: "#ffffff" },
    dark: { primary: "#ffc46b", foreground: "#2e1c00" },
  },
  rose: {
    name: "Rose",
    light: { primary: "#b01f55", foreground: "#ffffff" },
    dark: { primary: "#ff9dbb", foreground: "#3a0a1e" },
  },
  ink: {
    name: "Ink",
    light: { primary: "#000000", foreground: "#ffffff" },
    dark: { primary: "#ffffff", foreground: "#000000" },
  },
};

export const CORNERS: Record<CornersId, { name: string; radius: string }> = {
  sharp: { name: "Sharp", radius: "0px" },
  soft: { name: "Soft", radius: "8px" },
  round: { name: "Round", radius: "16px" },
};

/** Properties of the kit, as an app would set them. */
export type Variables = Partial<Record<`--cropskit-${string}`, string>>;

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
  default: { name: "Default", adjusts: { accent: "violet", corners: "sharp" } },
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

export const FIRST_LOOK: Look = { style: "default", accent: "violet", corners: "sharp" };

/** Each style starts from its own accent and corners. */
export const lookOf = (style: StyleId, before: Look): Look => ({
  ...before,
  ...STYLES[style].adjusts,
  style,
});

export const isFixed = (style: StyleId): boolean => !STYLES[style].adjusts;

export function variablesOf({ style, accent, corners }: Look, scheme: Scheme): Variables {
  if (isFixed(style)) return {};
  const { primary, foreground } = ACCENTS[accent][scheme];
  return {
    ...STYLES[style].neutrals?.[scheme],
    "--cropskit-primary": primary,
    "--cropskit-primary-foreground": foreground,
    "--cropskit-radius": CORNERS[corners].radius,
  };
}

/** What to paste into a stylesheet for this look. */
export function cssOf(look: Look, scheme: Scheme): string {
  const lines = Object.entries(variablesOf(look, scheme)).map(
    ([name, value]) => `  ${name}: ${value};`,
  );
  return [scheme === "dark" ? ".dark {" : ":root {", ...lines, "}"].join("\n");
}

/** Lets React set custom properties, which its types leave out. */
declare module "react" {
  // oxlint-disable-next-line typescript/no-empty-object-type -- this is how an interface is extended.
  interface CSSProperties extends Variables {}
}
