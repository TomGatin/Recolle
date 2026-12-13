import type { Rng } from '../generator/rng';

/** Swap: `tiles[cell]` is the tile shown in that cell; touching two tiles swaps them. */
export interface SwapState {
  cols: number;
  rows: number;
  tiles: number[];
  moves: number;
}

/** Mixes the tiles so that none starts in its own cell. */
export function shuffleSwap(cols: number, rows: number, rng: Rng): SwapState {
  const n = cols * rows;
  const tiles = Array.from({ length: n }, (_, i) => i);
  // Sattolo's algorithm: a single cycle through every tile, so no tile stays home.
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * i);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return { cols, rows, tiles, moves: 0 };
}

export const isHome = (s: SwapState, cell: number) => s.tiles[cell] === cell;

export function placedCount(s: SwapState): number {
  return s.tiles.filter((t, i) => t === i).length;
}

export function isSolved(s: SwapState): boolean {
  return placedCount(s) === s.tiles.length;
}

/** Swaps the tiles of two cells. A tile already in its cell stays put. */
export function swapCells(s: SwapState, a: number, b: number): boolean {
  if (a === b || isHome(s, a) || isHome(s, b)) return false;
  [s.tiles[a], s.tiles[b]] = [s.tiles[b], s.tiles[a]];
  s.moves++;
  return true;
}
