import { describe, expect, it } from 'vitest';
import { packShelves, type Size } from './atlas';
import { createRng } from '../generator/rng';

const overlap = (a: { x: number; y: number } & Size, b: { x: number; y: number } & Size) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('packShelves', () => {
  const rng = createRng(4);
  const sizes: Size[] = Array.from({ length: 2000 }, () => ({ w: 40 + Math.floor(rng() * 30), h: 40 + Math.floor(rng() * 30) }));

  it('places every rectangle inside a page, without overlaps', () => {
    const { placements, pages } = packShelves(sizes, 1024);
    const byPage = new Map<number, Array<{ x: number; y: number } & Size>>();
    sizes.forEach((s, i) => {
      const p = placements[i];
      expect(p.x + s.w).toBeLessThanOrEqual(pages[p.page].w);
      expect(p.y + s.h).toBeLessThanOrEqual(pages[p.page].h);
      const list = byPage.get(p.page) ?? [];
      for (const o of list) expect(overlap(o, { ...p, ...s })).toBe(false);
      list.push({ ...p, ...s });
      byPage.set(p.page, list);
    });
  });

  it('wastes little room', () => {
    const { pages } = packShelves(sizes, 1024);
    const used = sizes.reduce((a, s) => a + s.w * s.h, 0);
    const total = pages.reduce((a, p) => a + p.w * p.h, 0);
    expect(used / total).toBeGreaterThan(0.75);
  });

  it('refuses a rectangle bigger than a page', () => {
    expect(() => packShelves([{ w: 2000, h: 10 }], 1024)).toThrow();
  });
});
