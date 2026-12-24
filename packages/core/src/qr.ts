/** A QR code as rows of modules, where `true` is dark. The quiet zone is not included. */
export type QrMatrix = readonly (readonly boolean[])[];

/** How much damage a code survives: about 7% of it at `"L"`, 15% at `"M"`. */
export type QrErrorCorrection = "L" | "M";

type Level = {
  /** Identifies the level in the format information (ISO/IEC 18004, table 12). */
  formatBits: number;
  /** Error-correction codewords per block, for versions 1 to 40 (table 9). */
  eccPerBlock: readonly number[];
  /** Number of blocks, for versions 1 to 40 (table 9). */
  blocks: readonly number[];
};

/* oxfmt-ignore */
const LEVELS: Record<QrErrorCorrection, Level> = {
  L: {
    formatBits: 1,
    eccPerBlock: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  },
  M: {
    formatBits: 0,
    eccPerBlock: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  },
};

/** Which modules each of the eight masks flips (table 10). */
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** The narrowest light border that scanners are promised, in modules (section 9.1). */
const QUIET_ZONE = 4;

const bitOf = (value: number, index: number): boolean => ((value >>> index) & 1) === 1;

/** How many whole codewords fit a version, for data and error correction together. */
function codewordsIn(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const aligned = Math.floor(version / 7) + 2;
    modules -= (25 * aligned - 10) * aligned - 55;
    if (version >= 7) modules -= 36;
  }
  return Math.floor(modules / 8);
}

/** Row and column centres of a version's alignment patterns (annex E). */
function alignmentCentres(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const last = version * 4 + 10;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - step * (count - 2 - i))];
}

/** Multiplies in GF(2^8), modulo the polynomial 0x11D that QR codes use. */
function multiply(a: number, b: number): number {
  let product = 0;
  for (let i = 7; i >= 0; i -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    if (bitOf(b, i)) product ^= a;
  }
  return product;
}

/** The Reed-Solomon remainder of `data`: the codewords that let a scanner repair it. */
function errorCorrection(data: readonly number[], length: number): number[] {
  // The product of (x - 2^i), highest power first and without its leading 1.
  let divisor = [1];
  for (let i = 0, root = 1; i < length; i += 1, root = multiply(root, 2)) {
    const shifted = [...divisor, 0];
    divisor = shifted.map((term, j) => term ^ multiply(divisor[j - 1] ?? 0, root));
  }
  divisor.shift();
  let remainder = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ (remainder[0] ?? 0);
    remainder = divisor.map((term, i) => (remainder[i + 1] ?? 0) ^ multiply(term, factor));
  }
  return remainder;
}

/** Takes one codeword from each block in turn, so that damage spreads over all of them. */
const interleave = (blocks: readonly number[][], length: number): number[] =>
  Array.from({ length }, (_, i) => blocks.flatMap((block) => block[i] ?? [])).flat();

/** The message as codewords, in the order that a scanner reads them (sections 7.4 to 7.6). */
function codewordsFor(text: string, level: Level): { version: number; codewords: number[] } {
  const bytes = new TextEncoder().encode(text);
  for (let version = 1; version <= 40; version += 1) {
    const blocks = level.blocks[version - 1] ?? 0;
    const eccLength = level.eccPerBlock[version - 1] ?? 0;
    const total = codewordsIn(version);
    const capacity = total - blocks * eccLength;
    const lengthBits = version < 10 ? 8 : 16;
    if (4 + lengthBits + bytes.length * 8 > capacity * 8) continue;

    // Byte mode is 0100. The four zeros that end the message also fill its last codeword.
    const nibbles = [4];
    for (let shift = lengthBits - 4; shift >= 0; shift -= 4)
      nibbles.push((bytes.length >>> shift) & 15);
    for (const byte of bytes) nibbles.push(byte >>> 4, byte & 15);
    nibbles.push(0);
    const data = Array.from(
      { length: nibbles.length / 2 },
      (_, i) => ((nibbles[2 * i] ?? 0) << 4) | (nibbles[2 * i + 1] ?? 0),
    );
    for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

    // Later blocks may hold one more data codeword than earlier ones.
    const shortLength = Math.floor(total / blocks) - eccLength;
    const shortBlocks = blocks - (total % blocks);
    const dataBlocks: number[][] = [];
    for (let i = 0, start = 0; i < blocks; i += 1) {
      const end = start + shortLength + (i < shortBlocks ? 0 : 1);
      dataBlocks.push(data.slice(start, end));
      start = end;
    }
    const eccBlocks = dataBlocks.map((block) => errorCorrection(block, eccLength));
    return {
      version,
      codewords: [...interleave(dataBlocks, shortLength + 1), ...interleave(eccBlocks, eccLength)],
    };
  }
  throw new RangeError(
    `${bytes.length} bytes do not fit in a QR code. Shorten the text, or use error correction "L", which holds up to 2,953.`,
  );
}

/** How hard a pattern is to scan. Lower is better (section 7.8.3). */
function penalty(rows: QrMatrix): number {
  const size = rows.length;
  let score = 0;
  let dark = 0;
  const columns = rows.map((_, x) => rows.map((row) => row[x] === true));
  for (const line of [...rows, ...columns]) {
    const text = line.map(Number).join("");
    for (const [run] of text.matchAll(/0{5,}|1{5,}/g)) score += run.length - 2;
    // Looks like a finder pattern. The lookahead also counts matches that overlap.
    score += 40 * [...text.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  for (const [y, row] of rows.entries())
    for (const [x, module] of row.entries()) {
      if (module) dark += 1;
      const next = rows[y + 1];
      if (row[x + 1] === module && next?.[x] === module && next[x + 1] === module) score += 3;
    }
  return score + 10 * Math.floor(Math.abs((20 * dark) / size ** 2 - 10));
}

/**
 * Encodes text as a QR code, in the smallest version that holds it. The default, `"M"`, suits a
 * code read off a screen. Throws a `RangeError` if the text cannot fit in any version.
 */
export function encodeQr(text: string, options: { ecc?: QrErrorCorrection } = {}): QrMatrix {
  const level = LEVELS[options.ecc ?? "M"];
  const { version, codewords } = codewordsFor(text, level);
  const size = version * 4 + 17;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  /** Marks modules that belong to the code's structure, so that data flows around them. */
  const fixed: boolean[][] = grid.map((row) => [...row]);
  const fix = (x: number, y: number, dark: boolean): void => {
    const row = grid[y];
    const fixedRow = fixed[y];
    if (!row || !fixedRow || x < 0 || x >= size) return;
    row[x] = dark;
    fixedRow[x] = true;
  };

  for (let i = 0; i < size; i += 1) {
    fix(6, i, i % 2 === 0);
    fix(i, 6, i % 2 === 0);
  }
  /** Concentric squares, dark except for the rings at the distances in `light`. */
  const drawTarget = (cx: number, cy: number, radius: number, light: readonly number[]): void => {
    for (let dy = -radius; dy <= radius; dy += 1)
      for (let dx = -radius; dx <= radius; dx += 1)
        fix(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  const corners = [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const;
  for (const [x, y] of corners) drawTarget(x, y, 4, [2, 4]);
  const centres = alignmentCentres(version);
  for (const x of centres)
    for (const y of centres) {
      const hitsCorner = corners.some(([cx, cy]) => Math.abs(cx - x) < 5 && Math.abs(cy - y) < 5);
      if (!hitsCorner) drawTarget(x, y, 2, [1]);
    }

  if (version >= 7) {
    let remainder = version;
    for (let i = 0; i < 12; i += 1) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    const bits = (version << 12) | remainder;
    for (let i = 0; i < 18; i += 1) {
      const along = Math.floor(i / 3);
      const across = size - 11 + (i % 3);
      fix(across, along, bitOf(bits, i));
      fix(along, across, bitOf(bits, i));
    }
  }

  const drawFormat = (mask: number): void => {
    const data = (level.formatBits << 3) | mask;
    let remainder = data;
    for (let i = 0; i < 10; i += 1) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
    const bits = ((data << 10) | remainder) ^ 0x5412;
    for (let i = 0; i < 15; i += 1) {
      const dark = bitOf(bits, i);
      // One copy bends around the top-left corner, stepping over the timing patterns.
      if (i < 8) fix(8, i < 6 ? i : i + 1, dark);
      else fix(i === 8 ? 7 : 14 - i, 8, dark);
      // The other is split between the two remaining corners.
      if (i < 8) fix(size - 1 - i, 8, dark);
      else fix(8, size - 15 + i, dark);
    }
    fix(8, size - 8, true);
  };
  drawFormat(0);

  // Data snakes up and down in columns two wide, from the bottom right.
  let bit = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const isUpward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const y = isUpward ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        const row = grid[y];
        if (!row || fixed[y]?.[x]) continue;
        row[x] = bitOf(codewords[bit >>> 3] ?? 0, 7 - (bit & 7));
        bit += 1;
      }
    }
  }

  const candidates = MASKS.map((flips, mask) => {
    drawFormat(mask);
    return grid.map((row, y) => row.map((dark, x) => dark !== (!fixed[y]?.[x] && flips(x, y))));
  });
  const scores = candidates.map(penalty);
  return candidates[scores.indexOf(Math.min(...scores))] ?? grid;
}

/**
 * The squares that cameras look for, as their corner and width. The small one tells them how the code
 * is tilted, and is easy to miss once it falls apart into dots.
 */
const targetsOf = (count: number): [x: number, y: number, width: number][] => [
  [0, 0, 7],
  [count - 7, 0, 7],
  [0, count - 7, 7],
  ...(count > 21 ? [[count - 9, count - 9, 5] as [number, number, number]] : []),
];

/** A ring with a square in the middle, both with round corners. */
const roundTarget = (x: number, y: number, width: number): string =>
  `<rect x="${x + 0.5}" y="${y + 0.5}" width="${width - 1}" height="${width - 1}" rx="${width / 3.5}" fill="none" stroke="#000"/><rect x="${x + 2}" y="${y + 2}" width="${width - 4}" height="${width - 4}" rx="${width / 14}"/>`;

/**
 * Draws a QR code as an SVG that scales to its container. It is always black on white with a light
 * border, in dark mode too, because many scanners cannot read an inverted code. Hide it from
 * assistive technology or label it yourself.
 */
export function renderQrSvg(
  matrix: QrMatrix,
  options: {
    /** Light border, in modules. Never narrower than the 4 that scanners need. */
    quietZone?: number;
    /** Draws dots and round corners instead of squares. */
    isRounded?: boolean;
    /**
     * Leaves the middle empty for a logo, a fifth of the code wide at most. That is about 4% of it,
     * well within the 15% that a code at level `"M"` can lose.
     */
    hasHole?: boolean;
  } = {},
): string {
  const { isRounded = false, hasHole = false } = options;
  const quietZone = Math.max(QUIET_ZONE, options.quietZone ?? QUIET_ZONE);
  const count = matrix.length;
  const size = count + quietZone * 2;
  const fifth = hasHole ? Math.floor(count / 5) : 0;
  // Odd, like the code itself, so that it sits in the very middle.
  const hole = fifth - 1 + (fifth % 2);
  const isInHole = (at: number): boolean => Math.abs(2 * at - count + 1) < hole;
  const targets = isRounded ? targetsOf(count) : [];
  const isInTarget = (x: number, y: number): boolean =>
    targets.some(
      ([left, top, width]) => x >= left && x < left + width && y >= top && y < top + width,
    );

  let path = "";
  for (const [y, row] of matrix.entries()) {
    const isDrawn = (dark: boolean, x: number): boolean =>
      dark && !(isInHole(x) && isInHole(y)) && !isInTarget(x, y);
    const runs = row
      .map((dark, x) => Number(isDrawn(dark, x)))
      .join("")
      .matchAll(isRounded ? /1/g : /1+/g);
    for (const { index, 0: run } of runs)
      path += isRounded
        ? `M${index + quietZone + 0.5} ${y + quietZone + 0.5}h0`
        : `M${index + quietZone} ${y + quietZone}h${run.length}v1h-${run.length}z`;
  }
  const modules = isRounded
    ? `<path stroke="#000" stroke-width=".92" stroke-linecap="round" d="${path}"/>${targets.map(([x, y, width]) => roundTarget(x + quietZone, y + quietZone, width)).join("")}`
    : `<path d="${path}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"${isRounded ? "" : ' shape-rendering="crispEdges"'}><path fill="#fff" d="M0 0h${size}v${size}H0z"/>${modules}</svg>`;
}
