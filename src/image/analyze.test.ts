import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../generator/puzzle';
import {
  colourName,
  detailGrid,
  detailMap,
  difficulty,
  palette,
  pieceColours,
  suggestedPieces,
  type Pixels,
  type Rgb,
} from './analyze';

/** A picture drawn pixel by pixel. */
function picture(w: number, h: number, f: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = f(x, y);
      data.set([r, g, b, 255], 4 * (y * w + x));
    }
  }
  return { width: w, height: h, data };
}

const blue: Rgb = [40, 90, 200];
const red: Rgb = [210, 30, 30];
const plain = picture(80, 60, () => blue);
// Left half plain blue sky, right half black and white stripes.
const half = picture(80, 60, (x) => (x < 40 ? blue : Math.floor(x / 2) % 2 ? [255, 255, 255] : [0, 0, 0]));

describe('detail', () => {
  it('finds no detail in a plain picture and lots in stripes', () => {
    expect(Math.max(...detailMap(plain))).toBeLessThan(1e-6);
    const map = detailMap(half);
    expect(map[30 * 80 + 10]).toBeLessThan(1e-6);
    expect(map[30 * 80 + 60]).toBeGreaterThan(0.2);
  });

  it('keeps the detail on a coarse grid of digits', () => {
    const g = detailGrid(detailMap(half), 80, 60, 8);
    expect(g.rows).toBe(6);
    expect(g.values).toHaveLength(48);
    expect(g.values.slice(0, 3)).toBe('000');
    expect(g.values[6]).toBe('9');
  });

  it('rates plain pictures harder, and suggests fewer pieces for them', () => {
    expect(difficulty(detailMap(plain)).stars).toBe(5);
    expect(difficulty(detailMap(picture(80, 60, (x, y) => (Math.floor((x + y) / 2) % 2 ? red : blue)))).stars).toBe(1);
    const counts = [12, 24, 48, 100, 150, 300, 500];
    expect(suggestedPieces(5, counts)).toBe(24);
    expect(suggestedPieces(1, counts)).toBe(300);
    expect(suggestedPieces(1, [12, 24, 48])).toBe(48);
  });
});

describe('colours', () => {
  it('finds the main colours, most frequent first', () => {
    const p = palette(picture(60, 40, (x) => (x < 45 ? blue : red)), 4);
    expect(colourName(p[0])).toBe('bleu');
    expect(p.some((c) => colourName(c) === 'rouge')).toBe(true);
  });

  it('gives each piece the colour of most of its pixels', () => {
    const px = picture(60, 40, (x) => (x < 30 ? blue : red));
    const def = generatePuzzle({ width: 600, height: 400, cols: 4, rows: 2, seed: 1, style: 'tiles' });
    const colours = pieceColours(def, px, [blue, red]);
    expect(colours).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
  });

  it('names colours in French', () => {
    expect(colourName([250, 250, 250])).toBe('blanc');
    expect(colourName([10, 10, 10])).toBe('noir');
    expect(colourName([128, 128, 130])).toBe('gris');
    expect(colourName([40, 160, 60])).toBe('vert');
    expect(colourName([240, 210, 40])).toBe('jaune');
    expect(colourName([120, 70, 30])).toBe('marron');
    expect(colourName([245, 140, 30])).toBe('orange');
  });
});
