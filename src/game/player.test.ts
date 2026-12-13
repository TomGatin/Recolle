import { describe, expect, it, vi } from 'vitest';
import { generatePuzzle } from '../generator/puzzle';
import { createRng } from '../generator/rng';
import { Board, type ReplayLog } from './board';
import { ReplayPlayer, replayPace } from './player';

/** A short recorded game, solved piece by piece. */
function recordedGame() {
  const def = generatePuzzle({ width: 800, height: 600, cols: 3, rows: 2, seed: 9, style: 'classic' });
  const live = new Board(def);
  live.scatter(createRng(3));
  const log: ReplayLog = { start: live.snapshot(), events: [] };
  let clock = 0;
  live.recorder = { log, now: () => (clock += 100) };
  for (const p of def.pieces) {
    const gid = live.groupOf(p.id);
    live.moveGroup(gid, p.bounds.x - live.x(p.id) + 2, p.bounds.y - live.y(p.id));
    live.drop(gid, 10);
  }
  return { def, live, log };
}

describe('replayPace', () => {
  it('keeps the whole film between its bounds', () => {
    expect(replayPace(4, 5_000, 10_000) * 4).toBeCloseTo(5_000);
    expect(replayPace(1000, 5_000, 10_000) * 1000).toBeCloseTo(10_000);
    expect(replayPace(60) * 60).toBeCloseTo(8_000);
    expect(replayPace(0)).toBe(0);
  });
});

describe('ReplayPlayer', () => {
  it('rewinds to the start, and finishing gives back the won game', () => {
    const { def, live, log } = recordedGame();
    expect(live.isComplete()).toBe(true);
    const board = new Board(def, structuredClone(live.state));
    const view = { refresh: vi.fn(), pulse: vi.fn() };
    const player = new ReplayPlayer(board, view, log);
    player.rewind();
    expect(board.isComplete()).toBe(false);
    expect(board.state.pos).toEqual(log.start.pos);
    player.finish();
    expect(board.isComplete()).toBe(true);
    expect(board.state.pos).toEqual(live.state.pos);
  });

  it('plays every move in time and says when it ends', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    try {
      const { def, live, log } = recordedGame();
      const board = new Board(def, structuredClone(live.state));
      const view = { refresh: vi.fn(), pulse: vi.fn() };
      const player = new ReplayPlayer(board, view, log, { min: 1_000, max: 2_000 });
      const end = vi.fn();
      const progress: number[] = [];
      player.onEnd = end;
      player.onProgress = (f) => progress.push(f);
      player.rewind();
      player.play();
      await vi.advanceTimersByTimeAsync(2_500);
      expect(end).toHaveBeenCalledOnce();
      expect(board.isComplete()).toBe(true);
      expect(progress.at(-1)).toBe(1);
      // Each joining drop made the pieces sparkle.
      expect(view.pulse).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
