export type Scheme = "light" | "dark";
export type ThemeId = "default" | "jade" | "mono" | "win95" | "slop";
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

type Preset =
  /** What the visitor can go on to change. */
  | { name: string; accent: AccentId; corners: CornersId }
  /** Brings a stylesheet of its own, in `themes.css`, and has the last word on both. */
  | { name: string; fixed: Variables };

/** The three properties that change most, as an app would set them. */
export type Variables = {
  "--cropskit-primary": string;
  "--cropskit-primary-foreground": string;
  "--cropskit-radius": string;
};

const fixed = (primary: string, foreground: string, radius: string): Variables => ({
  "--cropskit-primary": primary,
  "--cropskit-primary-foreground": foreground,
  "--cropskit-radius": radius,
});

export const THEMES: Record<ThemeId, Preset> = {
  default: { name: "Default", accent: "violet", corners: "soft" },
  jade: { name: "Jade", accent: "jade", corners: "round" },
  mono: { name: "Monochrome", accent: "ink", corners: "sharp" },
  win95: { name: "Win95", fixed: fixed("#000080", "#ffffff", "0px") },
  slop: { name: "Slop", fixed: fixed("#7c3aed", "#ffffff", "24px") },
};

export type Look = { theme: ThemeId; accent: AccentId; corners: CornersId };

export const FIRST_LOOK: Look = { theme: "default", accent: "violet", corners: "soft" };

/** A preset starts from its own accent and corners. */
export function lookOf(theme: ThemeId, before: Look): Look {
  const preset = THEMES[theme];
  return "fixed" in preset
    ? { ...before, theme }
    : { theme, accent: preset.accent, corners: preset.corners };
}

export const isFixed = (theme: ThemeId): boolean => "fixed" in THEMES[theme];

export function variablesOf({ theme, accent, corners }: Look, scheme: Scheme): Variables {
  const preset = THEMES[theme];
  if ("fixed" in preset) return preset.fixed;
  const { primary, foreground } = ACCENTS[accent][scheme];
  return fixed(primary, foreground, CORNERS[corners].radius);
}

/** What to paste into a stylesheet for this look. */
export function cssOf(look: Look, scheme: Scheme): string {
  const lines = Object.entries(variablesOf(look, scheme)).map(
    ([name, value]) => `  ${name}: ${value};`,
  );
  return [":root {", ...lines, "}"].join("\n");
}

/** Lets React set custom properties, which its types leave out. */
declare module "react" {
  // oxlint-disable-next-line typescript/no-empty-object-type -- this is how an interface is extended.
  interface CSSProperties extends Partial<Variables> {}
}
