import { describe, expect, it } from 'vitest';
import { tapCounter } from './mode';

describe('tapCounter', () => {
  it('answers on the 20th quick tap only, then starts again', () => {
    const tap = tapCounter(20);
    const hits = Array.from({ length: 40 }, (_, i) => tap(i * 200)).flatMap((hit, i) => (hit ? [i + 1] : []));
    expect(hits).toEqual([20, 40]);
  });

  it('starts again after a pause', () => {
    const tap = tapCounter(3);
    expect([tap(0), tap(100), tap(5000), tap(5100), tap(5200)]).toEqual([false, false, false, false, true]);
  });
});
