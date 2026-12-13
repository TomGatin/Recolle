import { describe, expect, it } from 'vitest';
import { spawn, spawnStreamers, step, stepStreamers } from './confetti';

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

describe('streamers', () => {
  it('fly up from the bottom corners, unroll, then come down', () => {
    const ss = spawnStreamers(3, 12, 1280, 800, ['red']);
    let top = Infinity;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      stepStreamers(ss, 1 / 60, t);
      top = Math.min(top, ...ss.map((s) => s.y[0]));
    }
    // The heads reach the upper half of the screen.
    expect(top).toBeLessThan(400);
    for (const s of ss) {
      // Unrolled: the tail has left the cannon, and no link is stretched.
      expect(Math.hypot(s.x.at(-1)! - s.x[0], s.y.at(-1)! - s.y[0])).toBeGreaterThan(s.seg * 5);
      for (let i = 1; i < s.x.length; i++) expect(Math.hypot(s.x[i] - s.x[i - 1], s.y[i] - s.y[i - 1])).toBeLessThan(s.seg * 1.05);
    }
    for (let t = 1.2; t < 12; t += 1 / 60) stepStreamers(ss, 1 / 60, t);
    for (const s of ss) expect(Math.min(...s.y)).toBeGreaterThan(800);
  });
});
