/**
 * Compact, self-contained ISO/IEC 18004 QR Code (Byte mode, ECC Level L, Versions 1..8)
 * Generates genuinely scannable QR matrices and crisp inline SVG markup with zero external deps.
 */

// GF(256) with primitive polynomial 0x11d (285)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: number[], ecLen: number): number[] {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) {
        res[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return res;
}

interface QrVersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  alignment: number[];
}

// Level L specs for versions 1..10 (up to 271 bytes)
const VERSION_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, totalDataCodewords: 19, ecPerBlock: 7, blocks: 1, alignment: [] },
  { version: 2, size: 25, totalDataCodewords: 34, ecPerBlock: 10, blocks: 1, alignment: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 55, ecPerBlock: 15, blocks: 1, alignment: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 80, ecPerBlock: 20, blocks: 1, alignment: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 108, ecPerBlock: 26, blocks: 1, alignment: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 136, ecPerBlock: 18, blocks: 2, alignment: [6, 34] },
  { version: 7, size: 45, totalDataCodewords: 156, ecPerBlock: 20, blocks: 2, alignment: [6, 22, 38] },
  { version: 8, size: 49, totalDataCodewords: 194, ecPerBlock: 24, blocks: 2, alignment: [6, 24, 42] },
  { version: 9, size: 53, totalDataCodewords: 232, ecPerBlock: 30, blocks: 2, alignment: [6, 26, 46] },
  { version: 10, size: 57, totalDataCodewords: 274, ecPerBlock: 18, blocks: 4, alignment: [6, 28, 50] },
];

// Format info for ECC Level L (01) and Mask 0..7 (precomputed BCH + XOR 0x5412)
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

// Version info bits for versions 7..10
const VERSION_BITS: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
};

export interface QrMatrixResult {
  version: number;
  size: number;
  modules: boolean[][];
}

export function encodeQrMatrix(text: string): QrMatrixResult {
  const bytes = Array.from(new TextEncoder().encode(text));
  let spec = VERSION_SPECS.find((v) => {
    const countBits = v.version >= 10 ? 16 : 8;
    const neededBits = 4 + countBits + bytes.length * 8;
    return Math.ceil(neededBits / 8) <= v.totalDataCodewords;
  });
  if (!spec) {
    // Truncate safely if payload exceeds version 10 capacity
    spec = VERSION_SPECS[VERSION_SPECS.length - 1];
    bytes.length = Math.min(bytes.length, spec.totalDataCodewords - 3);
  }

  // Build bit stream: mode 0100 (byte), char count, payload bytes, terminator, pad
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.totalDataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCodewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.totalDataCodewords) {
    dataCodewords.push(padBytes[padIdx++ % 2]);
  }

  // Split into RS blocks & interleave
  const numBlocks = spec.blocks;
  const shortBlockLen = Math.floor(spec.totalDataCodewords / numBlocks);
  const numLongBlocks = spec.totalDataCodewords % numBlocks;
  const numShortBlocks = numBlocks - numLongBlocks;

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = shortBlockLen + (b >= numShortBlocks ? 1 : 0);
    const block = dataCodewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, spec.ecPerBlock));
  }

  const finalCodewords: number[] = [];
  const maxDataBlockLen = shortBlockLen + (numLongBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataBlockLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalCodewords.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const blk of ecBlocks) {
      finalCodewords.push(blk[i]);
    }
  }

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = spec.alignment;
  for (const ar of align) {
    for (const ac of align) {
      if (isFunction[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(ar + dr, ac + dc, dist === 0 || dist === 2);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, false);
  }
  for (let i = 0; i < 7; i++) {
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info for v >= 7
  const vBits = VERSION_BITS[spec.version];
  if (vBits !== undefined) {
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunction[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const cw = finalCodewords[bitIdx >>> 3];
          dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        const maskBit = (r + c) % 2 === 0;
        modules[r][c] = dark !== maskBit;
      }
    }
    upward = !upward;
  }

  // Write format info for Level L, mask 0
  const fmt = FORMAT_BITS_L[maskId];
  const fmtBit = (i: number) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) modules[8][i] = fmtBit(14 - i);
  modules[8][7] = fmtBit(8);
  modules[8][8] = fmtBit(7);
  modules[7][8] = fmtBit(6);
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = fmtBit(5 - i);
  for (let i = 0; i <= 6; i++) modules[size - 1 - i][8] = fmtBit(14 - i);
  for (let i = 0; i <= 7; i++) modules[8][size - 8 + i] = fmtBit(7 - i);

  return { version: spec.version, size, modules };
}

export function renderQrSvg(text: string, opts?: { fg?: string; bg?: string; quietZone?: number }): string {
  const { size, modules } = encodeQrMatrix(text);
  const quiet = opts?.quietZone ?? 3;
  const fg = opts?.fg ?? '#0B0F17';
  const bg = opts?.bg ?? '#FFFFFF';
  const full = size + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img" aria-label="QR-код подключения OmniAgents Mobile"><rect width="${full}" height="${full}" fill="${bg}"/><path d="${rects.join('')}" fill="${fg}"/></svg>`;
}
