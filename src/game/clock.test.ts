import { describe, expect, it } from 'vitest';
import { PlayClock } from './clock';

describe('PlayClock', () => {
  it('counts each moment once, however often it is read', () => {
    let t = 0;
    const clock = new PlayClock(5_000, () => t);
    clock.start();
    for (let i = 0; i < 10; i++) {
      t += 1_000;
      clock.total();
    }
    expect(clock.total()).toBe(15_000);
  });

  it('does not count while stopped, and starting twice changes nothing', () => {
    let t = 0;
    const clock = new PlayClock(0, () => t);
    clock.start();
    t = 2_000;
    clock.start();
    t = 3_000;
    expect(clock.stop()).toBe(3_000);
    t = 60_000;
    expect(clock.total()).toBe(3_000);
    clock.start();
    t = 61_000;
    expect(clock.total()).toBe(4_000);
  });
});
