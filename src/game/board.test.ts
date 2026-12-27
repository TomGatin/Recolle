import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../generator/puzzle';
import { createRng } from '../generator/rng';
import { applyEvent, Board, type ReplayLog } from './board';

const def = generatePuzzle({ width: 400, height: 400, cols: 4, rows: 4, seed: 7, style: 'classic' });
const tol = 20;

/** Moves piece `id` to its home position shifted by (ox, oy), plus (dx, dy). */
function place(b: Board, id: number, ox: number, oy: number, dx = 0, dy = 0) {
  const p = def.pieces[id];
  b.moveGroup(b.groupOf(id), p.bounds.x + ox + dx - b.x(id), p.bounds.y + oy + dy - b.y(id));
}

describe('Board', () => {
  it('scatters every piece off the board', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    for (const p of def.pieces) {
      const cx = b.x(p.id) + p.bounds.w / 2;
      const cy = b.y(p.id) + p.bounds.h / 2;
      expect(cx < 0 || cx > 400 || cy < 0 || cy > 400).toBe(true);
    }
    expect(b.progress()).toBe(0);
  });

  it('snaps two close neighbours and merges them', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    place(b, 0, 1000, 1000);
    place(b, 1, 1000, 1000, 8, -5);
    const { gid, result } = b.drop(b.groupOf(1), tol);
    expect(result.merged).toBe(1);
    expect(b.groupOf(0)).toBe(gid);
    expect(b.x(1) - b.x(0)).toBeCloseTo(def.pieces[1].bounds.x - def.pieces[0].bounds.x);
    expect(b.groupCount).toBe(15);
  });

  it('does not snap pieces that are too far or not neighbours', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    place(b, 0, 1000, 1000);
    place(b, 1, 1000, 1000, 40, 0);
    place(b, 5, 1000, 1000); // diagonal to 0: not a neighbour
    expect(b.drop(b.groupOf(1), tol).result.merged).toBe(0);
    expect(b.groupCount).toBe(16);
  });

  it('locks a group on the board, then its neighbours', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    place(b, 0, 0, 0, 5, 5);
    expect(b.drop(b.groupOf(0), tol).result.locked).toBe(true);
    expect(b.isLocked(0)).toBe(true);
    place(b, 4, 0, 0, -6, 3);
    const r = b.drop(b.groupOf(4), tol);
    expect(r.result.merged).toBe(1);
    expect(b.isLocked(4)).toBe(true);
    expect(b.x(4)).toBeCloseTo(def.pieces[4].bounds.x);
  });

  it('detects the win and survives a save', () => {
    const b = new Board(def);
    b.scatter(createRng(3));
    for (const p of def.pieces) {
      place(b, p.id, 0, 0, 3, -3);
      b.drop(b.groupOf(p.id), tol);
    }
    expect(b.isComplete()).toBe(true);
    expect(b.progress()).toBe(1);
    const copy = new Board(def, JSON.parse(JSON.stringify(b.state)));
    expect(copy.isComplete()).toBe(true);
    expect(copy.membersOf(copy.groupOf(0))).toHaveLength(16);
  });

  it('puts loose pieces in La boîte and takes them out', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    expect(b.store(5)).toBe(true);
    expect(b.store(2, 0)).toBe(true);
    expect(b.tray).toEqual([2, 5]);
    expect(b.inTray(5)).toBe(true);
    b.unstore(5, 900, 900);
    expect(b.tray).toEqual([2]);
    expect([b.x(5), b.y(5)]).toEqual([900, 900]);
  });

  it('keeps joined and placed pieces out of La boîte', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    place(b, 0, 1000, 1000);
    place(b, 1, 1000, 1000, 3, 0);
    b.drop(b.groupOf(1), tol);
    place(b, 15, 0, 0, 2, 2);
    b.drop(b.groupOf(15), tol);
    expect(b.store(0)).toBe(false);
    expect(b.store(15)).toBe(false);
    expect(b.storeAll(createRng(3))).toBe(def.pieces.length - 3);
    expect(b.inTray(0) || b.inTray(1) || b.inTray(15)).toBe(false);
  });

  it('takes pieces out of La boîte around the board, and plays it again the same', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    const log: ReplayLog = { start: b.snapshot(), events: [] };
    b.recorder = { log, now: () => 0 };
    b.storeAll(createRng(2));
    expect(b.unstoreAll([0, 1, 2], createRng(3))).toBe(3);
    expect(b.tray.length).toBe(def.pieces.length - 3);
    for (const id of [0, 1, 2]) {
      const { w, h } = def.pieces[id].bounds;
      const [cx, cy] = [b.x(id) + w / 2, b.y(id) + h / 2];
      expect(cx < 0 || cx > 400 || cy < 0 || cy > 400).toBe(true);
    }
    // Pieces already out stay where they are.
    expect(b.unstoreAll([0, 1, 2], createRng(4))).toBe(0);

    const again = new Board(def, structuredClone({ ...log.start, group: def.pieces.map((p) => p.id), locked: def.pieces.map(() => false) }));
    for (const e of log.events) applyEvent(again, e);
    expect(again.state).toEqual(b.state);
  });

  it('leaves La boîte out of the view and of snapping', () => {
    const b = new Board(def);
    place(b, 1, 5000, 5000);
    b.store(1);
    const e = b.extent();
    expect(e.x + e.w).toBeLessThan(1000);
    place(b, 0, 5000, 5000, 2, 0);
    expect(b.drop(b.groupOf(0), tol).result.merged).toBe(0);
  });

  it('only snaps upright pieces', () => {
    const b = new Board(def);
    b.scatter(createRng(1));
    place(b, 0, 1000, 1000);
    place(b, 1, 1000, 1000, 3, 0);
    b.rotate(1);
    expect(b.drop(b.groupOf(1), tol).result.merged).toBe(0);
    b.rotate(1);
    b.rotate(1);
    b.rotate(1);
    expect(b.rot(1)).toBe(0);
    expect(b.drop(b.groupOf(1), tol).result.merged).toBe(1);
    expect(b.rotate(1)).toBe(false);
  });

  it('opens saves made before La boîte and rotation existed', () => {
    const old = new Board(def);
    const { pos, group, locked } = old.state;
    const b = new Board(def, { pos, group, locked });
    expect(b.tray).toEqual([]);
    expect(b.rot(3)).toBe(0);
  });
});

describe('replay', () => {
  it('plays a recorded game again to the same state', () => {
    const def = generatePuzzle({ width: 800, height: 600, cols: 4, rows: 3, seed: 5, style: 'classic' });
    const live = new Board(def);
    const rng = createRng(11);
    live.scatter(rng);
    live.scatterRotations(rng);
    let clock = 0;
    const log: ReplayLog = { start: live.snapshot(), events: [] };
    live.recorder = { log, now: () => (clock += 250) };

    // A game: turn pieces upright, tidy up, take pieces out and drop them home.
    for (const p of def.pieces) while (live.rot(p.id) !== 0) live.rotate(p.id);
    live.storeAll(rng);
    live.store(def.pieces[0].id, 0);
    for (const p of def.pieces) {
      if (live.inTray(p.id)) live.unstore(p.id, p.bounds.x + 3, p.bounds.y - 2);
      const gid = live.groupOf(p.id);
      live.moveGroup(gid, p.bounds.x - live.x(p.id) + 1, p.bounds.y - live.y(p.id));
      live.drop(gid, 10);
    }
    expect(live.isComplete()).toBe(true);
    expect(log.events.length).toBeGreaterThan(12);
    expect(log.events.every((e, i) => i === 0 || e.t > log.events[i - 1].t)).toBe(true);

    const again = new Board(def, structuredClone({ ...log.start, group: def.pieces.map((p) => p.id), locked: def.pieces.map(() => false) }));
    for (const e of JSON.parse(JSON.stringify(log.events))) applyEvent(again, e);
    expect(again.isComplete()).toBe(true);
    expect(again.state.pos).toEqual(live.state.pos);
    expect(again.state.tray).toEqual(live.state.tray);
  });
});
