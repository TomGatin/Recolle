import { flatten, pointInPolygon } from '../generator/geometry';
import type { PuzzleDef } from '../generator/puzzle';
import { createRng } from '../generator/rng';

/**
 * Picture analysis on a small copy of the picture (about 160 px wide):
 * where the details are (Sobel gradient), its main colours (k-means) and how
 * hard a puzzle of it will be. Small enough to run on the page in a few
 * milliseconds.
 */
export interface Pixels {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: Uint8ClampedArray;
}

export type Rgb = [number, number, number];

export const ANALYSIS_SIDE = 160;

/** Draws a picture small enough to analyse. */
export function samplePixels(
  src: CanvasImageSource & { width: number; height: number },
  crop = { x: 0, y: 0, w: src.width, h: src.height },
  side = ANALYSIS_SIDE,
): Pixels {
  const s = Math.min(1, side / Math.max(crop.w, crop.h));
  const w = Math.max(1, Math.round(crop.w * s));
  const h = Math.max(1, Math.round(crop.h * s));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
}

/**
 * Sobel gradient strength at each pixel, from 0 to 1: the strongest of the
 * three colour channels, so a red next to a blue of the same brightness
 * still counts as detail.
 */
export function detailMap({ width: w, height: h, data }: Pixels): Float32Array {
  const out = new Float32Array(w * h);
  for (let ch = 0; ch < 3; ch++) {
    const at = (x: number, y: number) =>
      data[4 * (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) + ch] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx =
          at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
        const gy =
          at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
        // The strongest possible gradient is 4 (black next to white): scale to 0..1.
        const v = Math.min(1, Math.hypot(gx, gy) / 4);
        if (v > out[y * w + x]) out[y * w + x] = v;
      }
    }
  }
  return out;
}

/**
 * Detail averaged on a coarse grid of `cols` columns (rows follow the
 * picture's shape), as digits 0 to 9: small enough to save with a puzzle.
 */
export function detailGrid(map: Float32Array, w: number, h: number, cols = 24): { cols: number; rows: number; values: string } {
  const rows = Math.max(1, Math.round((cols * h) / w));
  const sums = new Float32Array(cols * rows);
  const counts = new Uint32Array(cols * rows);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = Math.min(rows - 1, Math.floor((y * rows) / h)) * cols + Math.min(cols - 1, Math.floor((x * cols) / w));
      sums[k] += map[y * w + x];
      counts[k]++;
    }
  }
  let max = 0;
  const avg = Array.from(sums, (s, k) => (counts[k] ? s / counts[k] : 0));
  for (const v of avg) max = Math.max(max, v);
  const values = avg.map((v) => (max > 0 ? Math.round((v / max) * 9) : 0)).join('');
  return { cols, rows, values };
}

/** Main colours of the picture (k-means on its pixels), most frequent first. */
export function palette({ data }: Pixels, k = 6, seed = 1): Rgb[] {
  const n = data.length / 4;
  const rng = createRng(seed);
  const pts: Rgb[] = [];
  const step = Math.max(1, Math.floor(n / 4000));
  for (let i = 0; i < n; i += step) pts.push([data[4 * i], data[4 * i + 1], data[4 * i + 2]]);
  if (pts.length === 0) return [];
  // k-means++ seeding: each new centre is far from the ones already picked.
  const centres: Rgb[] = [pts[Math.floor(rng() * pts.length)]];
  while (centres.length < Math.min(k, pts.length)) {
    const d = pts.map((p) => Math.min(...centres.map((c) => dist2(p, c))));
    const total = d.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let r = rng() * total;
    let i = 0;
    while (r > d[i] && i < d.length - 1) r -= d[i++];
    centres.push(pts[i]);
  }
  let counts: number[] = [];
  for (let round = 0; round < 12; round++) {
    const sums = centres.map(() => [0, 0, 0]);
    counts = centres.map(() => 0);
    for (const p of pts) {
      const c = nearest(p, centres);
      sums[c][0] += p[0];
      sums[c][1] += p[1];
      sums[c][2] += p[2];
      counts[c]++;
    }
    centres.forEach((c, i) => {
      if (counts[i]) for (let j = 0; j < 3; j++) c[j] = Math.round(sums[i][j] / counts[i]);
    });
  }
  return centres
    .map((c, i) => ({ c: [...c] as Rgb, n: counts[i] }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.c);
}

const dist2 = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export function nearest(p: Rgb, colours: Rgb[]): number {
  let best = 0;
  let bd = Infinity;
  colours.forEach((c, i) => {
    const d = dist2(p, c);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/**
 * How hard the picture is, from 1 to 5 stars: large plain areas (sky, sea,
 * snow) have pieces that all look alike. `flat` is the share of the
 * picture with almost no detail.
 */
export function difficulty(map: Float32Array): { stars: number; flat: number } {
  let flat = 0;
  for (const v of map) if (v < 0.04) flat++;
  const share = map.length ? flat / map.length : 0;
  const stars = share < 0.25 ? 1 : share < 0.4 ? 2 : share < 0.55 ? 3 : share < 0.7 ? 4 : 5;
  return { stars, flat: share };
}

/** Piece count suggested for a picture: fewer pieces when it is hard. */
export function suggestedPieces(stars: number, available: readonly number[]): number {
  const wish = [300, 150, 100, 48, 24][Math.min(5, Math.max(1, stars)) - 1];
  return available.filter((n) => n <= wish).at(-1) ?? available[0];
}

/**
 * The palette colour of each piece: the one most of its pixels are closest
 * to, from a grid of points inside the piece.
 */
export function pieceColours(def: PuzzleDef, px: Pixels, colours: Rgb[]): number[] {
  const sx = px.width / def.params.width;
  const sy = px.height / def.params.height;
  return def.pieces.map((p) => {
    const poly = flatten(p.outline, 6);
    const votes = new Array(colours.length).fill(0);
    const n = 5;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const q = { x: p.bounds.x + ((i + 0.5) / n) * p.bounds.w, y: p.bounds.y + ((j + 0.5) / n) * p.bounds.h };
        if (!pointInPolygon(q, poly)) continue;
        const x = Math.min(px.width - 1, Math.max(0, Math.floor(q.x * sx)));
        const y = Math.min(px.height - 1, Math.max(0, Math.floor(q.y * sy)));
        const o = 4 * (y * px.width + x);
        votes[nearest([px.data[o], px.data[o + 1], px.data[o + 2]], colours)]++;
      }
    }
    const best = votes.indexOf(Math.max(...votes));
    return best < 0 ? 0 : best;
  });
}

/** A French name for a colour, for the colour filter's buttons. */
export function colourName([r, g, b]: Rgb): string {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  if (l > 0.88) return 'blanc';
  if (l < 0.13) return 'noir';
  if (s < 0.18) return 'gris';
  let h = 0;
  const d = max - min;
  const R = r / 255,
    G = g / 255,
    B = b / 255;
  if (max === R) h = 60 * (((G - B) / d) % 6);
  else if (max === G) h = 60 * ((B - R) / d + 2);
  else h = 60 * ((R - G) / d + 4);
  if (h < 0) h += 360;
  if ((h < 45 || h >= 330) && l < 0.4) return 'marron';
  if (h < 15 || h >= 345) return 'rouge';
  if (h < 45) return l < 0.5 ? 'marron' : 'orange';
  if (h < 70) return 'jaune';
  if (h < 165) return 'vert';
  if (h < 255) return 'bleu';
  if (h < 290) return 'violet';
  return 'rose';
}
