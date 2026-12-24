export type Scheme = "light" | "dark";
export type Theme = { primary: string; foreground: string; radius: string };

export const DEFAULTS: Record<Scheme, Theme> = {
  light: { primary: "#5044c8", foreground: "#ffffff", radius: "10px" },
  dark: { primary: "#b5aeff", foreground: "#171331", radius: "10px" },
};
export const JADE: Record<Scheme, Theme> = {
  light: { primary: "#096450", foreground: "#ffffff", radius: "4px" },
  dark: { primary: "#73e1bf", foreground: "#092d27", radius: "4px" },
};

const variablesOf = (theme: Theme | undefined): Record<string, string | undefined> => ({
  "--cropskit-primary": theme?.primary,
  "--cropskit-primary-foreground": theme?.foreground,
  "--cropskit-radius": theme?.radius,
});

/** What to put into a stylesheet for this theme. */
export function cssOf(theme: Theme): string {
  const lines = Object.entries(variablesOf(theme)).map(([name, value]) => `  ${name}: ${value};`);
  return [":root {", ...lines, "}"].join("\n");
}

/** Restyles the demo while it runs, the way an app would: with three properties and a class. */
export function applyTheme(page: Document, scheme: Scheme, theme: Theme | undefined): void {
  const { classList, style } = page.documentElement;
  classList.toggle("dark", scheme === "dark");
  classList.toggle("light", scheme === "light");
  for (const [name, value] of Object.entries(variablesOf(theme)))
    if (value === undefined) style.removeProperty(name);
    else style.setProperty(name, value);
}

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast ratio of WCAG between two `#rrggbb` colors. */
export function contrast(one: string, other: string): number {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].toSorted((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}
