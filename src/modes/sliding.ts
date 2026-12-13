import type { Rng } from '../generator/rng';

/**
 * Taquin (sliding puzzle). `tiles[cell]` is the tile shown in that cell;
 * tile n-1 (the bottom-right one) is the empty square.
 */
export interface SlidingState {
  cols: number;
  rows: number;
  tiles: number[];
  moves: number;
}

export const blankTile = (s: Pick<SlidingState, 'cols' | 'rows'>) => s.cols * s.rows - 1;

export function solvedTiles(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

export function isSolved(tiles: readonly number[]): boolean {
  return tiles.every((t, i) => t === i);
}

/** Tiles in their own cell (the empty square left out). */
export function placedCount(s: SlidingState): number {
  const blank = blankTile(s);
  return s.tiles.filter((t, i) => t === i && t !== blank).length;
}

/**
 * Whether the empty square can be brought back to order: inversions of the
 * tiles plus, on even widths, the empty square's row distance to the bottom,
 * must be even.
 */
export function isSolvable(tiles: readonly number[], cols: number, rows: number): boolean {
  const blank = cols * rows - 1;
  const order = tiles.filter((t) => t !== blank);
  let inversions = 0;
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (order[i] > order[j]) inversions++;
  const blankRow = Math.floor(tiles.indexOf(blank) / cols);
  const parity = cols % 2 === 1 ? inversions : inversions + (rows - 1 - blankRow);
  return parity % 2 === 0;
}

/**
 * Mixes the tiles by random legal moves, so the puzzle can always be solved,
 * then brings the empty square back to its corner.
 */
export function shuffleSliding(cols: number, rows: number, rng: Rng): SlidingState {
  const s: SlidingState = { cols, rows, tiles: solvedTiles(cols * rows), moves: 0 };
  const blank = blankTile(s);
  do {
    let prev = -1;
    for (let k = 0; k < 40 * cols * rows; k++) {
      const at = s.tiles.indexOf(blank);
      const options = around(at, cols, rows).filter((c) => c !== prev);
      swap(s.tiles, at, options[Math.floor(rng() * options.length)]);
      prev = at;
    }
    // The empty square ends in its own corner, as on a real taquin.
    let at = s.tiles.indexOf(blank);
    for (; at % cols !== cols - 1; at++) swap(s.tiles, at, at + 1);
    for (; at < cols * (rows - 1); at += cols) swap(s.tiles, at, at + cols);
  } while (isSolved(s.tiles));
  return s;
}

function swap(a: number[], i: number, j: number) {
  const t = a[i];
  a[i] = a[j];
  a[j] = t;
}

function around(cell: number, cols: number, rows: number): number[] {
  const r = Math.floor(cell / cols);
  const c = cell % cols;
  const out: number[] = [];
  if (r > 0) out.push(cell - cols);
  if (c < cols - 1) out.push(cell + 1);
  if (r < rows - 1) out.push(cell + cols);
  if (c > 0) out.push(cell - 1);
  return out;
}

/**
 * Touching a tile in the empty square's row or column slides it and every
 * tile between towards the empty square. Returns the cells that moved
 * (from → to), or nothing when the tile cannot slide.
 */
export function slide(s: SlidingState, cell: number): Array<{ tile: number; from: number; to: number }> {
  const { cols } = s;
  const blank = s.tiles.indexOf(blankTile(s));
  if (cell === blank) return [];
  const sameRow = Math.floor(cell / cols) === Math.floor(blank / cols);
  const sameCol = cell % cols === blank % cols;
  if (!sameRow && !sameCol) return [];
  const step = sameRow ? (cell > blank ? 1 : -1) : cell > blank ? cols : -cols;
  const moved: Array<{ tile: number; from: number; to: number }> = [];
  for (let at = blank; at !== cell; at += step) {
    moved.push({ tile: s.tiles[at + step], from: at + step, to: at });
    swap(s.tiles, at, at + step);
  }
  s.moves++;
  return moved;
}
