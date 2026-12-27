import type { PuzzleDef } from '../generator/puzzle';
import type { Rng } from '../generator/rng';

/** Saveable state of a game. */
export interface BoardState {
  /** Flat (x, y) position of the top-left corner of each piece's box. */
  pos: number[];
  /** Group id of each piece. */
  group: number[];
  /** Piece placed at its final spot on the board. */
  locked: boolean[];
  /** Pieces put away in La boîte (the tray), in display order. Missing in old saves. */
  tray?: number[];
  /** Quarter turns of each piece (0 = upright). Missing in old saves. */
  rot?: number[];
}

/**
 * One move of a game, enough to play it again through the same logic:
 * d: a group dropped with piece `id`'s corner at (x, y); u: a piece taken
 * out of La boîte; s: a piece put in it; r: a piece turned; a: Tout ranger;
 * o: Tout sortir, with the x, y of each piece.
 * `t` is the play time, in milliseconds.
 */
export type ReplayEvent =
  | { t: number; m: 'd'; id: number; x: number; y: number; tol: number }
  | { t: number; m: 'u'; id: number; x: number; y: number }
  | { t: number; m: 's'; id: number; i: number }
  | { t: number; m: 'r'; id: number }
  | { t: number; m: 'a'; ids: number[] }
  | { t: number; m: 'o'; ids: number[]; at: number[] };

export interface ReplayLog {
  /** Where the pieces were when the game started. */
  start: { pos: number[]; rot: number[]; tray: number[] };
  events: ReplayEvent[];
}

export interface SnapResult {
  merged: number;
  locked: boolean;
}

/**
 * Pure puzzle logic: positions, groups of joined pieces and snapping.
 * Independent from rendering, so it can be tested.
 */
export class Board {
  readonly def: PuzzleDef;
  readonly state: BoardState;
  private members = new Map<number, number[]>();
  private traySet = new Set<number>();
  /** When set, every move is written to the log (for the replay). */
  recorder?: { log: ReplayLog; now: () => number };

  constructor(def: PuzzleDef, state?: BoardState) {
    this.def = def;
    const n = def.pieces.length;
    this.state = {
      pos: def.pieces.flatMap((p) => [p.bounds.x, p.bounds.y]),
      group: def.pieces.map((p) => p.id),
      locked: new Array(n).fill(false),
    };
    this.load(state ?? this.state);
  }

  /** Puts every piece as a saved state says (also used to rewind a replay). */
  load(state: BoardState): void {
    const n = this.def.pieces.length;
    Object.assign(this.state, state);
    this.state.tray ??= [];
    this.state.rot ??= new Array(n).fill(0);
    this.traySet = new Set(this.state.tray);
    this.members = new Map();
    for (let i = 0; i < n; i++) {
      const g = this.state.group[i];
      const list = this.members.get(g);
      if (list) list.push(i);
      else this.members.set(g, [i]);
    }
  }

  get pieceCount(): number {
    return this.def.pieces.length;
  }

  get groupCount(): number {
    return this.members.size;
  }

  groupOf(id: number): number {
    return this.state.group[id];
  }

  membersOf(gid: number): readonly number[] {
    return this.members.get(gid) ?? [];
  }

  x(id: number): number {
    return this.state.pos[2 * id];
  }

  y(id: number): number {
    return this.state.pos[2 * id + 1];
  }

  isLocked(id: number): boolean {
    return this.state.locked[id];
  }

  /** Where the pieces are now, as the start of a replay log. */
  snapshot(): ReplayLog['start'] {
    return { pos: [...this.state.pos], rot: [...this.state.rot!], tray: [...this.state.tray!] };
  }

  private record(e: DistributiveOmit<ReplayEvent, 't'>) {
    const r = this.recorder;
    if (r) r.log.events.push({ ...e, t: Math.round(r.now()) } as ReplayEvent);
  }

  /** Pieces in La boîte, in display order. */
  get tray(): readonly number[] {
    return this.state.tray!;
  }

  inTray(id: number): boolean {
    return this.traySet.has(id);
  }

  /** Only a loose piece (not joined, not placed) can go in La boîte. */
  canStore(id: number): boolean {
    return !this.state.locked[id] && this.membersOf(this.groupOf(id)).length === 1;
  }

  /** Puts a loose piece in La boîte at `index` (the end by default). */
  store(id: number, index = Infinity): boolean {
    if (!this.canStore(id)) return false;
    const tray = this.state.tray!;
    const at = tray.indexOf(id);
    if (at >= 0) tray.splice(at, 1);
    const at2 = Math.max(0, Math.min(index, tray.length));
    tray.splice(at2, 0, id);
    this.traySet.add(id);
    this.record({ m: 's', id, i: at2 });
    return true;
  }

  /** Takes a piece out of La boîte and puts its box's corner at (x, y) on the table. */
  unstore(id: number, x: number, y: number): void {
    const tray = this.state.tray!;
    const at = tray.indexOf(id);
    if (at >= 0) tray.splice(at, 1);
    this.traySet.delete(id);
    this.state.pos[2 * id] = x;
    this.state.pos[2 * id + 1] = y;
    this.record({ m: 'u', id, x: round(x), y: round(y) });
  }

  /** "Tout ranger": every loose piece on the table goes in La boîte, in a random order. */
  storeAll(rng: Rng): number {
    const loose = this.def.pieces.map((p) => p.id).filter((id) => !this.inTray(id) && this.canStore(id));
    for (let i = loose.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [loose[i], loose[j]] = [loose[j], loose[i]];
    }
    const recorder = this.recorder;
    this.recorder = undefined;
    for (const id of loose) this.store(id);
    this.recorder = recorder;
    if (loose.length) this.record({ m: 'a', ids: loose });
    return loose.length;
  }

  /** "Tout sortir": these pieces of La boîte go back on the table, scattered around the board. */
  unstoreAll(ids: readonly number[], rng: Rng, aspect = 1): number {
    const out = ids.filter((id) => this.inTray(id));
    if (!out.length) return 0;
    const spot = this.scatterSpots(rng, aspect);
    const at = out.flatMap((id) => spot(id).map(round));
    this.takeOut(out, at);
    return out.length;
  }

  /** Puts pieces of La boîte on the table; `at` holds x, y for each one. */
  takeOut(ids: readonly number[], at: readonly number[]): void {
    const recorder = this.recorder;
    this.recorder = undefined;
    ids.forEach((id, i) => this.unstore(id, at[2 * i], at[2 * i + 1]));
    this.recorder = recorder;
    this.record({ m: 'o', ids: [...ids], at: [...at] });
  }

  rot(id: number): number {
    return this.state.rot![id];
  }

  /** Turns a loose piece a quarter turn clockwise. Joined pieces are always upright. */
  rotate(id: number): boolean {
    if (!this.canStore(id)) return false;
    this.state.rot![id] = (this.state.rot![id] + 1) % 4;
    this.record({ m: 'r', id });
    return true;
  }

  /** Gives every piece a random orientation (puzzles played with rotation). */
  scatterRotations(rng: Rng): void {
    for (const p of this.def.pieces) this.state.rot![p.id] = Math.floor(rng() * 4);
  }

  /** Progress: joins made over the total number of joins. */
  progress(): number {
    const n = this.pieceCount;
    return n <= 1 ? 1 : (n - this.groupCount) / (n - 1);
  }

  isComplete(): boolean {
    return this.groupCount === 1;
  }

  moveGroup(gid: number, dx: number, dy: number): void {
    for (const id of this.membersOf(gid)) {
      this.state.pos[2 * id] += dx;
      this.state.pos[2 * id + 1] += dy;
    }
  }

  /**
   * Scatters the pieces around the board, without their centre landing on it.
   * The scatter area is ~2.5 times the board's area and takes the screen's
   * shape (`aspect` = width / height): in portrait, pieces go mostly above
   * and below the board.
   */
  scatter(rng: Rng, aspect = 1): void {
    const spot = this.scatterSpots(rng, aspect);
    for (const p of this.def.pieces) [this.state.pos[2 * p.id], this.state.pos[2 * p.id + 1]] = spot(p.id);
  }

  /** Gives a random place around the board for a piece (its box's corner). */
  private scatterSpots(rng: Rng, aspect: number): (id: number) => [number, number] {
    const { width: W, height: H } = this.def.params;
    const area = 2.5 * W * H;
    let rw = Math.sqrt(area * aspect);
    let rh = area / rw;
    if (rw < W * 1.15) {
      rw = W * 1.15;
      rh = area / rw;
    } else if (rh < H * 1.15) {
      rh = H * 1.15;
      rw = area / rh;
    }
    const x0 = (W - rw) / 2;
    const y0 = (H - rh) / 2;
    return (id) => {
      const { bounds } = this.def.pieces[id];
      let cx = 0,
        cy = 0;
      for (let tries = 0; tries < 100; tries++) {
        cx = x0 + rng() * rw;
        cy = y0 + rng() * rh;
        if (cx < 0 || cx > W || cy < 0 || cy > H) break;
      }
      return [cx - bounds.w / 2, cy - bounds.h / 2];
    };
  }

  /** Area covered by the board and the pieces (to fit the view). */
  extent(): { x: number; y: number; w: number; h: number } {
    let minX = 0,
      minY = 0,
      maxX = this.def.params.width,
      maxY = this.def.params.height;
    for (const p of this.def.pieces) {
      if (this.inTray(p.id)) continue;
      minX = Math.min(minX, this.x(p.id));
      minY = Math.min(minY, this.y(p.id));
      maxX = Math.max(maxX, this.x(p.id) + p.bounds.w);
      maxY = Math.max(maxY, this.y(p.id) + p.bounds.h);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  private merge(a: number, b: number): number {
    if (a === b) return a;
    const la = this.members.get(a)!;
    const lb = this.members.get(b)!;
    const [keep, drop, lk, ld] = la.length >= lb.length ? [a, b, la, lb] : [b, a, lb, la];
    for (const id of ld) this.state.group[id] = keep;
    lk.push(...ld);
    this.members.delete(drop);
    if (ld.some((id) => this.state.locked[id]) || lk.some((id) => this.state.locked[id])) {
      for (const id of lk) this.state.locked[id] = true;
    }
    return keep;
  }

  /**
   * Call when a group is released. It snaps to every neighbour whose relative
   * position is right (within `tol`), then to its spot on the board.
   * Returns the group's final id and what happened.
   */
  drop(gid: number, tol: number): { gid: number; result: SnapResult } {
    const result: SnapResult = { merged: 0, locked: false };
    const pieces = this.def.pieces;
    const lead = this.membersOf(gid)[0];
    this.record({ m: 'd', id: lead, x: this.x(lead), y: this.y(lead), tol });
    // A turned piece fits nowhere until it is upright again.
    if (this.membersOf(gid).some((id) => this.rot(id) !== 0)) return { gid, result };
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of this.membersOf(gid)) {
        for (const nb of pieces[id].neighbors) {
          if (this.state.group[nb] === gid || this.inTray(nb) || this.rot(nb) !== 0) continue;
          const ex = pieces[nb].bounds.x - pieces[id].bounds.x;
          const ey = pieces[nb].bounds.y - pieces[id].bounds.y;
          const ax = this.x(nb) - this.x(id);
          const ay = this.y(nb) - this.y(id);
          if (Math.hypot(ax - ex, ay - ey) < tol) {
            const wasLocked = this.state.locked[nb];
            this.moveGroup(gid, ax - ex, ay - ey);
            gid = this.merge(gid, this.state.group[nb]);
            result.merged++;
            if (wasLocked) result.locked = true;
            changed = true;
            break;
          }
        }
        if (changed) break;
      }
    }

    const first = this.membersOf(gid)[0];
    if (!this.state.locked[first]) {
      const dx = pieces[first].bounds.x - this.x(first);
      const dy = pieces[first].bounds.y - this.y(first);
      if (Math.hypot(dx, dy) < tol) {
        this.moveGroup(gid, dx, dy);
        for (const id of this.membersOf(gid)) this.state.locked[id] = true;
        result.locked = true;
      }
    }
    return { gid, result };
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const round = (v: number) => Math.round(v * 10) / 10;

/**
 * Plays one move of a log on a board (without recording it). Returns the
 * pieces that may have changed place.
 */
export function applyEvent(board: Board, e: ReplayEvent): number[] {
  switch (e.m) {
    case 'd': {
      const gid = board.groupOf(e.id);
      board.moveGroup(gid, e.x - board.x(e.id), e.y - board.y(e.id));
      const { gid: after } = board.drop(gid, e.tol);
      return [...board.membersOf(after)];
    }
    case 'u':
      board.unstore(e.id, e.x, e.y);
      return [e.id];
    case 's':
      board.store(e.id, e.i);
      return [e.id];
    case 'r':
      board.rotate(e.id);
      return [e.id];
    case 'a':
      for (const id of e.ids) board.store(id);
      return e.ids;
    case 'o':
      board.takeOut(e.ids, e.at);
      return e.ids;
  }
}
