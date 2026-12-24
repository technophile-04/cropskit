import { encodeQr, renderQrSvg } from "@cropskit/core/pairing";
import { Resvg } from "@resvg/resvg-js";
import * as fc from "fast-check";
import jsQR from "jsqr";
import { describe, expect, test } from "vite-plus/test";

const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
/** The shape of a real one: topic, expiry, relay, symmetric key and requested methods. */
const PAIRING_URI = `wc:${"7f6e504bfad60b485450578e05678ed3".repeat(2)}@2?expiryTimestamp=1798094845&relay-protocol=irn&symKey=587d5484ce2a2a6ee3ba1962fdd7e8588e06200c46823bd18fbd67def96ad303&methods=wc_sessionPropose%2Cwc_sessionAuthenticate`;

/** Draws an SVG at `scale` pixels per module, on a dark page. */
function rasterize(svg: string, scale: number) {
  // Finding the system's fonts takes longer than drawing, and there is no text.
  const font = { loadSystemFonts: false };
  const { width } = new Resvg(svg, { font });
  const fitTo = { mode: "width", value: Math.round(width * scale) } as const;
  return new Resvg(svg, { font, fitTo, background: "#0a0a0a" }).render();
}

/** What a phone reads off the screen. */
function scan(svg: string, scale = 4): string | undefined {
  const { pixels, width, height } = rasterize(svg, scale);
  return jsQR(new Uint8ClampedArray(pixels), width, height)?.data;
}

describe("a QR code", () => {
  test.each(["L", "M"] as const)("reads back as the pairing URI, at level %s", (ecc) => {
    expect(PAIRING_URI.length).toBeGreaterThanOrEqual(230);
    expect(scan(renderQrSvg(encodeQr(PAIRING_URI, { ecc })))).toBe(PAIRING_URI);
  });

  test.each(["L", "M"] as const)("reads back as a checksummed address, at level %s", (ecc) => {
    expect(scan(renderQrSvg(encodeQr(ADDRESS, { ecc })))).toBe(ADDRESS);
  });

  test.each([
    ["dots", { isRounded: true }],
    ["dots around a logo", { isRounded: true, hasHole: true }],
    ["squares around a logo", { hasHole: true }],
  ])("reads back when drawn as %s, from near and far", (_, options) => {
    for (const text of [ADDRESS, PAIRING_URI])
      for (const scale of [3, 4, 8])
        expect(scan(renderQrSvg(encodeQr(text), options), scale)).toBe(text);
  });

  // The most bytes that versions 1, 9, 10, 25 and 40 hold, from ISO/IEC 18004 table 7.
  test.each([
    ["L", 17, 21],
    ["L", 230, 53],
    ["L", 271, 57],
    ["L", 1273, 117],
    ["L", 2953, 177],
    ["M", 14, 21],
    ["M", 180, 53],
    ["M", 213, 57],
    ["M", 997, 117],
    ["M", 2331, 177],
  ] as const)("at level %s holds %i bytes in %i modules, and no more", (ecc, bytes, modules) => {
    const text = "wc".repeat(bytes).slice(0, bytes);
    const matrix = encodeQr(text, { ecc });
    expect(matrix).toHaveLength(modules);
    expect(scan(renderQrSvg(matrix))).toBe(text);

    if (modules < 177) expect(encodeQr(`${text}w`, { ecc })).toHaveLength(modules + 4);
    else expect(() => encodeQr(`${text}w`, { ecc })).toThrow(RangeError);
  });

  test("reads back whatever text it was given", () => {
    void fc.assert(
      fc.property(fc.string({ unit: "grapheme", minLength: 1, maxLength: 120 }), (text) => {
        expect(scan(renderQrSvg(encodeQr(text)))).toBe(text);
      }),
      { numRuns: 60 },
    );
  });
});

/** Width of the light border on each side, in modules, and the colours used. */
function measure(svg: string) {
  const { pixels, width } = rasterize(svg, 1);
  const colours = new Set<string>();
  const dark: { x: number; y: number }[] = [];
  for (let i = 0; i < pixels.length; i += 4) {
    const colour = pixels.subarray(i, i + 4).toString("hex");
    colours.add(colour);
    if (colour === "000000ff") dark.push({ x: (i / 4) % width, y: Math.floor(i / 4 / width) });
  }
  const xs = dark.map(({ x }) => x);
  const ys = dark.map(({ y }) => y);
  const border = [xs, ys].flatMap((axis) => [Math.min(...axis), width - 1 - Math.max(...axis)]);
  return { border, colours: [...colours].toSorted() };
}

describe("renderQrSvg", () => {
  test.each([
    ["by default", undefined, 4],
    ["when asked for less than scanners need", 1, 4],
    ["when asked for more", 6, 6],
  ])("leaves a quiet zone %s", (_, quietZone, expected) => {
    const svg = renderQrSvg(encodeQr(ADDRESS), quietZone === undefined ? {} : { quietZone });
    expect(measure(svg).border).toEqual([expected, expected, expected, expected]);
  });

  test("keeps the middle light for a logo, a fifth of the code at most", () => {
    // 29 modules and the quiet zone, so that the hole is 5 wide around module 18.
    const svg = renderQrSvg(encodeQr(ADDRESS), { hasHole: true });
    const { pixels, width } = rasterize(svg, 1);
    expect(width).toBe(37);
    const isLight = (x: number, y: number): boolean => pixels[(y * width + x) * 4] === 255;
    const middle = [16, 17, 18, 19, 20];
    expect(middle.every((y) => middle.every((x) => isLight(x, y)))).toBe(true);
    expect([...Array(7).keys()].every((i) => isLight(15, 15 + i) && isLight(21, 15 + i))).toBe(
      false,
    );
  });

  test("is crisp black on white, even on a dark page", () => {
    const svg = renderQrSvg(encodeQr(ADDRESS));
    expect(measure(svg).colours).toEqual(["000000ff", "ffffffff"]);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).not.toMatch(/currentColor|<image|<style/);
  });
});
