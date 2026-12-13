import { describe, expect, it } from 'vitest';
import { spawn, step } from './confetti';

describe('confetti', () => {
  it('is the same for the same seed', () => {
    expect(spawn(4, 20, 800, 600, ['red'])).toEqual(spawn(4, 20, 800, 600, ['red']));
  });

  it('starts from the bottom corners and flies up towards the middle', () => {
    const ps = spawn(1, 40, 800, 600, ['red', 'blue']);
    for (const p of ps) {
      expect(p.y).toBe(600);
      expect(p.x === 0 || p.x === 800).toBe(true);
      expect(p.vy).toBeLessThan(0);
      expect(Math.sign(p.vx)).toBe(p.x === 0 ? 1 : -1);
    }
  });

  it('rises into the screen, then falls out of it', () => {
    const ps = spawn(2, 30, 800, 600, ['red']);
    let top = Infinity;
    for (let t = 0; t < 1; t += 1 / 60) {
      step(ps, 1 / 60);
      top = Math.min(top, ...ps.map((p) => p.y));
    }
    expect(top).toBeLessThan(300);
    for (let t = 0; t < 8; t += 1 / 60) step(ps, 1 / 60);
    for (const p of ps) expect(p.y).toBeGreaterThan(600);
  });
});
