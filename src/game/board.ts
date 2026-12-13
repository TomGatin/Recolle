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

  constructor(def: PuzzleDef, state?: BoardState) {
    this.def = def;
    const n = def.pieces.length;
    this.state = state ?? {
      pos: def.pieces.flatMap((p) => [p.bounds.x, p.bounds.y]),
      group: def.pieces.map((p) => p.id),
      locked: new Array(n).fill(false),
    };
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
    for (const p of this.def.pieces) {
      let cx = 0,
        cy = 0;
      for (let tries = 0; tries < 100; tries++) {
        cx = x0 + rng() * rw;
        cy = y0 + rng() * rh;
        if (cx < 0 || cx > W || cy < 0 || cy > H) break;
      }
      this.state.pos[2 * p.id] = cx - p.bounds.w / 2;
      this.state.pos[2 * p.id + 1] = cy - p.bounds.h / 2;
    }
  }

  /** Area covered by the board and the pieces (to fit the view). */
  extent(): { x: number; y: number; w: number; h: number } {
    let minX = 0,
      minY = 0,
      maxX = this.def.params.width,
      maxY = this.def.params.height;
    for (const p of this.def.pieces) {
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
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of this.membersOf(gid)) {
        for (const nb of pieces[id].neighbors) {
          if (this.state.group[nb] === gid) continue;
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
