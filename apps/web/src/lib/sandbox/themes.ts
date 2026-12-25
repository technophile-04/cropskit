export type Scheme = "light" | "dark";
export type AccentId = "violet" | "jade" | "blue" | "amber" | "rose" | "ink";
export type CornersId = "sharp" | "soft" | "round";

export const SCHEMES: Record<Scheme, { name: string }> = {
  light: { name: "Light" },
  dark: { name: "Dark" },
};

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

/** The properties that color and shape the kit. */
export function themeOf(accent: AccentId, corners: CornersId, scheme: Scheme): Variables {
  const { primary, foreground } = ACCENTS[accent][scheme];
  return {
    "--cropskit-primary": primary,
    "--cropskit-primary-foreground": foreground,
    "--cropskit-radius": CORNERS[corners].radius,
  };
}

/** The same for an app that is light or dark, whichever the page or its visitor prefers. */
export function themeOfBoth(accent: AccentId, corners: CornersId): Variables {
  const { light, dark } = ACCENTS[accent];
  return {
    "--cropskit-primary": `light-dark(${light.primary}, ${dark.primary})`,
    "--cropskit-primary-foreground": `light-dark(${light.foreground}, ${dark.foreground})`,
    "--cropskit-radius": CORNERS[corners].radius,
  };
}

/** What to paste into a stylesheet to get the same. */
export function cssOf(variables: Variables, selector: string): string {
  const lines = Object.entries(variables).map(([name, value]) => `  ${name}: ${value};`);
  return [`${selector} {`, ...lines, "}"].join("\n");
}

/** Lets React set custom properties, which its types leave out. */
declare module "react" {
  // oxlint-disable-next-line typescript/no-empty-object-type -- this is how an interface is extended.
  interface CSSProperties extends Variables {}
}
