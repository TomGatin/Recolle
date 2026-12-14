/**
 * Playing time: what was saved, plus the time since the clock last started.
 * Reading it never adds anything twice, however often the game is saved.
 */
export class PlayClock {
  private since: number | undefined;

  constructor(
    private banked: number,
    private now: () => number = () => performance.now(),
  ) {}

  get running(): boolean {
    return this.since !== undefined;
  }

  /** Total playing time, in milliseconds. */
  total(): number {
    return this.banked + (this.since !== undefined ? this.now() - this.since : 0);
  }

  start(): void {
    this.since ??= this.now();
  }

  /** Stops counting; returns the total. */
  stop(): number {
    this.banked = this.total();
    this.since = undefined;
    return this.banked;
  }
}
