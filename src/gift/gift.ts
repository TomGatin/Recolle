import type { PuzzleParams } from '../generator/puzzle';
import type { Credit } from '../library/catalog';
import { addChunks, isPng, readChunks } from './png';

/**
 * A puzzle given to someone: a PNG card (the blurred picture with a few
 * words) that hides the puzzle's picture and settings in two private chunks.
 * Android only shares pictures, videos and documents between apps, so a
 * picture is what can travel by message or e-mail and come back to Recolle.
 */
export interface GiftData {
  v: 1;
  title: string;
  params: PuzzleParams;
  /** Shown at the end of the puzzle. */
  message?: string;
  from?: string;
  credit?: Credit;
}

const DATA = 'rcPz';
const IMAGE = 'rcIm';
export const MESSAGE_MAX = 400;

const STYLES = ['classic', 'tiles', 'free', 'hex', 'adaptive'];
const MODES = [undefined, 'jigsaw', 'mystery', 'sliding', 'swap'];

export function packGift(card: Uint8Array, data: GiftData, image: Uint8Array): Uint8Array {
  return addChunks(card, [
    { type: DATA, data: new TextEncoder().encode(JSON.stringify(data)) },
    { type: IMAGE, data: image },
  ]);
}

/** The puzzle hidden in a gift card, or nothing if the file is not one (or is damaged). */
export function unpackGift(bytes: Uint8Array): { data: GiftData; image: Uint8Array } | undefined {
  if (!isPng(bytes)) return undefined;
  let chunks;
  try {
    chunks = readChunks(bytes);
  } catch {
    return undefined;
  }
  const json = chunks.find((c) => c.type === DATA);
  const image = chunks.find((c) => c.type === IMAGE);
  if (!json || !image) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(json.data));
  } catch {
    return undefined;
  }
  return isGift(data) ? { data: clean(data), image: image.data } : undefined;
}

function isGift(d: unknown): d is GiftData {
  if (typeof d !== 'object' || d === null) return false;
  const g = d as Record<string, unknown>;
  const p = g.params as Record<string, unknown> | undefined;
  const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  return (
    g.v === 1 &&
    typeof g.title === 'string' &&
    typeof p === 'object' &&
    p !== null &&
    int(p.width, 1, 8192) &&
    int(p.height, 1, 8192) &&
    int(p.cols, 2, 100) &&
    int(p.rows, 2, 100) &&
    Number.isFinite(p.seed) &&
    STYLES.includes(p.style as string) &&
    MODES.includes(p.mode as string | undefined)
  );
}

/** Keeps only what a gift may carry, with texts cut to a sane length. */
function clean(g: GiftData): GiftData {
  const text = (s: unknown, max: number) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, max) : undefined);
  const p = g.params;
  const d = p.density;
  const density =
    d && Number.isInteger(d.cols) && Number.isInteger(d.rows) && typeof d.values === 'string' && /^[0-9]*$/.test(d.values)
      ? { cols: d.cols, rows: d.rows, values: d.values.slice(0, 10_000), small: d.small === 'flat' ? ('flat' as const) : ('detail' as const) }
      : undefined;
  return {
    v: 1,
    title: text(g.title, 80) ?? 'Puzzle',
    params: {
      width: p.width,
      height: p.height,
      cols: p.cols,
      rows: p.rows,
      seed: p.seed,
      style: p.style,
      rotation: p.rotation === true,
      mode: p.mode,
      density,
    },
    message: text(g.message, MESSAGE_MAX),
    from: text(g.from, 40),
    credit: g.credit && typeof g.credit.author === 'string' ? g.credit : undefined,
  };
}
