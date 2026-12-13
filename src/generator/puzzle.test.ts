import { describe, expect, it } from 'vitest';
import { flatten, polygonArea, reverseEdge } from './geometry';
import { cutLines, generatePuzzle, gridFor, type PuzzleParams } from './puzzle';

const base: PuzzleParams = { width: 1200, height: 900, cols: 8, rows: 6, seed: 42, style: 'classic' };

describe('gridFor', () => {
  it('gives near-square pieces', () => {
    const { cols, rows } = gridFor(100, 4 / 3);
    expect(cols * rows).toBeGreaterThanOrEqual(90);
    expect(cols * rows).toBeLessThanOrEqual(110);
    const pieceRatio = 4 / 3 / cols / (1 / rows);
    expect(pieceRatio).toBeGreaterThan(0.8);
    expect(pieceRatio).toBeLessThan(1.25);
  });
});

describe('generatePuzzle', () => {
  for (const style of ['classic', 'tiles'] as const) {
    describe(style, () => {
      const def = generatePuzzle({ ...base, style });

      it('has the right number of pieces', () => {
        expect(def.pieces).toHaveLength(base.cols * base.rows);
      });

      it('has closed, continuous outlines', () => {
        for (const p of def.pieces) {
          const o = p.outline;
          for (let i = 0; i < o.length; i++) {
            const end = o[i][3];
            const start = o[(i + 1) % o.length][0];
            expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(1e-9);
          }
        }
      });

      it('covers the whole image with no gap or overlap', () => {
        const total = def.pieces.reduce((s, p) => s + polygonArea(flatten(p.outline, 60)), 0);
        expect(Math.abs(total - base.width * base.height) / (base.width * base.height)).toBeLessThan(1e-3);
        for (const p of def.pieces) expect(polygonArea(flatten(p.outline, 20))).toBeGreaterThan(0);
      });
    });
  }

  it('shares each edge with its neighbour, reversed', () => {
    const def = generatePuzzle(base);
    const { cols } = base;
    // Piece (r,c): 3 cubics per inner edge, in the order top, right, bottom, left.
    const sides = (id: number) => {
      const p = def.pieces[id];
      const out = p.outline;
      let i = 0;
      const take = (n: number) => out.slice(i, (i += n));
      const n = (interior: boolean) => (interior ? 3 : 1);
      return {
        top: take(n(p.row > 0)),
        right: take(n(p.col < cols - 1)),
        bottom: take(n(p.row < base.rows - 1)),
        left: take(n(p.col > 0)),
      };
    };
    for (const p of def.pieces) {
      if (p.col < cols - 1) expect(reverseEdge(sides(p.id + 1).left)).toEqual(sides(p.id).right);
      if (p.row < base.rows - 1) expect(reverseEdge(sides(p.id + cols).top)).toEqual(sides(p.id).bottom);
    }
  });

  it('is deterministic: same seed, same puzzle; other seed, other puzzle', () => {
    expect(generatePuzzle(base)).toEqual(generatePuzzle(base));
    expect(generatePuzzle({ ...base, seed: 43 }).pieces[9].outline).not.toEqual(generatePuzzle(base).pieces[9].outline);
  });

  it('has tabs on both sides (not all pointing the same way)', () => {
    const def = generatePuzzle({ ...base, cols: 20, rows: 20 });
    // Tab pointing up: the actual curve goes well past the top line.
    const outward = def.pieces.filter(
      (p) => Math.min(...flatten(p.outline, 20).map((q) => q.y)) < p.row * def.pieceHeight - def.pieceHeight * 0.15,
    ).length;
    expect(outward).toBeGreaterThan(100);
    expect(outward).toBeLessThan(280);
  });
});

describe('cutLines', () => {
  it('draws every cut exactly once', () => {
    const def = generatePuzzle(base);
    const { cols, rows } = base;
    expect(cutLines(def)).toHaveLength(2 * cols * rows + cols + rows);
  });
});
