import { applyEvent, type Board, type BoardState, type ReplayLog } from './board';

/** What the player needs from the game view. */
export interface PlayerView {
  refresh(ids: Iterable<number>): void;
  pulse?(ids: readonly number[], placed: boolean): void;
}

/** Spreads the moves of a game over a film lasting between min and max milliseconds. */
export function replayPace(events: number, min = 8_000, max = 40_000): number {
  const total = Math.min(max, Math.max(min, events * 120));
  return events ? total / events : 0;
}

/** The state of a board at the start of a game, ready to play the log again. */
export function startState(board: Board, log: ReplayLog): BoardState {
  return {
    pos: [...log.start.pos],
    rot: [...log.start.rot],
    tray: [...log.start.tray],
    group: board.def.pieces.map((p) => p.id),
    locked: board.def.pieces.map(() => false),
  };
}

/**
 * Plays a recorded game again on a board, sped up: each drop slides the
 * group to where it was dropped, then joins it as it was joined.
 */
export class ReplayPlayer {
  private step = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame: number | undefined;
  private playing = false;
  onProgress?: (fraction: number) => void;
  onEnd?: () => void;

  constructor(
    private board: Board,
    private view: PlayerView,
    private log: ReplayLog,
    private bounds: { min: number; max: number } = { min: 8_000, max: 40_000 },
  ) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.next();
  }

  pause(): void {
    this.playing = false;
    this.stopTimers();
  }

  /** Back to the first move (the board's starting state). */
  rewind(): void {
    this.pause();
    this.board.load(startState(this.board, this.log));
    this.view.refresh(this.board.def.pieces.map((p) => p.id));
    this.step = 0;
    this.onProgress?.(0);
  }

  /** Jumps to the end at once. */
  finish(): void {
    this.pause();
    const changed = new Set<number>();
    while (this.step < this.log.events.length) for (const id of applyEvent(this.board, this.log.events[this.step++])) changed.add(id);
    this.view.refresh(changed);
    this.onProgress?.(1);
  }

  private stopTimers() {
    clearTimeout(this.timer);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.timer = this.frame = undefined;
  }

  private next = () => {
    if (!this.playing) return;
    const { events } = this.log;
    if (this.step >= events.length) {
      this.playing = false;
      this.onEnd?.();
      return;
    }
    const pace = replayPace(events.length, this.bounds.min, this.bounds.max);
    const e = events[this.step++];
    this.onProgress?.(this.step / events.length);
    const b = this.board;
    if (e.m !== 'd') {
      this.view.refresh(applyEvent(b, e));
      this.timer = setTimeout(this.next, pace);
      return;
    }
    const gid = b.groupOf(e.id);
    const fromX = b.x(e.id);
    const fromY = b.y(e.id);
    const members = [...b.membersOf(gid)];
    const t0 = performance.now();
    const glide = Math.max(60, pace * 0.8);
    const animate = () => {
      const k = Math.min(1, (performance.now() - t0) / glide);
      const ease = 1 - (1 - k) ** 3;
      b.moveGroup(gid, fromX + (e.x - fromX) * ease - b.x(e.id), fromY + (e.y - fromY) * ease - b.y(e.id));
      this.view.refresh(members);
      if (k < 1) {
        this.frame = requestAnimationFrame(animate);
        return;
      }
      const changed = applyEvent(b, e);
      this.view.refresh(changed);
      // Same sparkle as during the game, when the drop joined or placed it.
      const after = b.membersOf(b.groupOf(e.id));
      const placed = b.isLocked(e.id);
      if (after.length > members.length || placed) this.view.pulse?.(after, placed);
      this.timer = setTimeout(this.next, pace - glide);
    };
    this.frame = requestAnimationFrame(animate);
  };
}
