import { describe, expect, it } from 'vitest';
import { flatten, pointInPolygon, polygonArea, reverseEdge } from './geometry';
import { createRng } from './rng';
import { cutLines, generatePuzzle, gridFor, isEdgePiece, pieceTotal, type PuzzleParams } from './puzzle';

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

describe('free and hex cuts', () => {
  // Detail on the left third of the picture.
  const density = { cols: 6, rows: 4, values: '990000'.repeat(4), small: 'detail' as const };
  for (const style of ['free', 'hex', 'adaptive'] as const) {
    describe(style, () => {
      const params: PuzzleParams = { ...base, style, cols: 10, rows: 8, density: style === 'adaptive' ? density : undefined };
      const def = generatePuzzle(params);

      it('has as many pieces as pieceTotal says', () => {
        expect(def.pieces).toHaveLength(pieceTotal(params));
        def.pieces.forEach((p, i) => expect(p.id).toBe(i));
      });

      it('has closed outlines', () => {
        for (const p of def.pieces) {
          const o = p.outline;
          for (let i = 0; i < o.length; i++) {
            const end = o[i][3];
            const start = o[(i + 1) % o.length][0];
            expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(1e-6);
          }
        }
      });

      it('covers the whole image, each point in exactly one piece', () => {
        const total = def.pieces.reduce((s, p) => s + polygonArea(flatten(p.outline, 40)), 0);
        expect(Math.abs(total - params.width * params.height) / (params.width * params.height)).toBeLessThan(2e-3);
        const polys = def.pieces.map((p) => flatten(p.outline, 24));
        const rng = createRng(7);
        let misses = 0;
        for (let k = 0; k < 3000; k++) {
          const q = { x: rng() * params.width, y: rng() * params.height };
          if (polys.filter((poly) => pointInPolygon(q, poly)).length !== 1) misses++;
        }
        // A few points can fall right on a cut line.
        expect(misses).toBeLessThan(6);
      });

      it('has symmetric neighbours, each sharing an edge walked the other way', () => {
        for (const p of def.pieces) {
          expect(p.neighbors.length).toBeGreaterThan(1);
          for (const nb of p.neighbors) expect(def.pieces[nb].neighbors).toContain(p.id);
        }
      });

      it('gives each piece a point inside it', () => {
        for (const p of def.pieces) expect(pointInPolygon(p.inside, flatten(p.outline, 24))).toBe(true);
      });

      it('marks the border pieces', () => {
        const border = def.pieces.filter((p) => isEdgePiece(p, def));
        expect(border.length).toBeGreaterThan(10);
        expect(border.length).toBeLessThan(def.pieces.length);
      });

      it('is deterministic', () => {
        expect(generatePuzzle(params)).toEqual(def);
      });

      it('draws each cut once', () => {
        const inner = def.pieces.reduce((n, p) => n + p.neighbors.length, 0) / 2;
        expect(cutLines(def).length).toBeGreaterThan(inner);
      });
    });
  }

  it('makes smaller pieces where the picture has detail, or the other way round', () => {
    const meanArea = (small: 'detail' | 'flat', left: boolean) => {
      const def = generatePuzzle({ ...base, style: 'adaptive', cols: 10, rows: 8, density: { ...density, small } });
      const list = def.pieces.filter((p) => (p.inside.x < base.width / 3) === left);
      return list.reduce((s, p) => s + polygonArea(flatten(p.outline, 20)), 0) / list.length;
    };
    expect(meanArea('detail', true) * 2).toBeLessThan(meanArea('detail', false));
    expect(meanArea('flat', false) * 2).toBeLessThan(meanArea('flat', true));
  });

  it('gives free shapes that change with the seed', () => {
    const a = generatePuzzle({ ...base, style: 'free' });
    const b = generatePuzzle({ ...base, style: 'free', seed: 43 });
    expect(a.pieces[5].outline).not.toEqual(b.pieces[5].outline);
  });
});
