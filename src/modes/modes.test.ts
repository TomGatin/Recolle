import { describe, expect, it } from 'vitest';
import { createRng } from '../generator/rng';
import { blankTile, isSolvable, isSolved, placedCount, shuffleSliding, slide } from './sliding';
import { isSolved as swapSolved, placedCount as swapPlaced, shuffleSwap, swapCells } from './swap';

describe('sliding', () => {
  it('knows which layouts can be solved', () => {
    expect(isSolvable([0, 1, 2, 3, 4, 5, 6, 7, 8], 3, 3)).toBe(true);
    // Two tiles swapped: the classic unsolvable taquin.
    expect(isSolvable([1, 0, 2, 3, 4, 5, 6, 7, 8], 3, 3)).toBe(false);
    expect(isSolvable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14], 4, 4)).toBe(true);
    expect(isSolvable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 13, 15], 4, 4)).toBe(false);
  });

  for (const [cols, rows] of [
    [3, 3],
    [4, 4],
    [4, 3],
    [5, 4],
  ]) {
    it(`shuffles a ${cols}×${rows} taquin that can be solved, empty square in its corner`, () => {
      for (let seed = 1; seed < 30; seed++) {
        const s = shuffleSliding(cols, rows, createRng(seed));
        expect([...s.tiles].sort((a, b) => a - b)).toEqual(s.tiles.map((_, i) => i));
        expect(isSolved(s.tiles)).toBe(false);
        expect(s.tiles[cols * rows - 1]).toBe(blankTile(s));
        expect(isSolvable(s.tiles, cols, rows)).toBe(true);
      }
    });
  }

  it('slides a line of tiles towards the empty square', () => {
    const s = { cols: 3, rows: 3, tiles: [0, 1, 2, 3, 4, 5, 6, 7, 8], moves: 0 };
    expect(slide(s, 4)).toEqual([]);
    const moved = slide(s, 6);
    expect(moved).toEqual([
      { tile: 7, from: 7, to: 8 },
      { tile: 6, from: 6, to: 7 },
    ]);
    expect(s.tiles).toEqual([0, 1, 2, 3, 4, 5, 8, 6, 7]);
    slide(s, 0);
    expect(s.tiles).toEqual([8, 1, 2, 0, 4, 5, 3, 6, 7]);
    expect(s.moves).toBe(2);
    expect(placedCount(s)).toBe(4);
  });

  it('can be solved by undoing the moves', () => {
    const s = { cols: 3, rows: 3, tiles: [0, 1, 2, 3, 4, 5, 6, 7, 8], moves: 0 };
    slide(s, 6);
    slide(s, 0);
    slide(s, 6);
    slide(s, 8);
    expect(isSolved(s.tiles)).toBe(true);
  });
});

describe('swap', () => {
  it('starts with no tile in its cell', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = shuffleSwap(4, 3, createRng(seed));
      expect(swapPlaced(s)).toBe(0);
      expect([...s.tiles].sort((a, b) => a - b)).toEqual(s.tiles.map((_, i) => i));
    }
  });

  it('swaps two cells, but never a tile already in place', () => {
    const s = { cols: 2, rows: 2, tiles: [1, 0, 2, 3], moves: 0 };
    expect(swapCells(s, 0, 2)).toBe(false);
    expect(swapCells(s, 0, 0)).toBe(false);
    expect(swapCells(s, 0, 1)).toBe(true);
    expect(swapSolved(s)).toBe(true);
    expect(s.moves).toBe(1);
  });
});
