import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const PHOTO = fileURLToPath(new URL('./fixtures/photo.jpg', import.meta.url));

/** Waits until a game is on screen and its debug hook is ready. */
export async function waitForGame(page: Page, timeout = 15_000) {
  await page.waitForFunction(() => (window as any).recolle?.board, undefined, { timeout });
  await expect(page.locator('.loading')).toBeHidden();
}

/** Imports the fixture photo and creates a puzzle (12 pieces by default). */
export async function createPuzzle(
  page: Page,
  opts: { pieces?: number; rotation?: boolean; style?: string; mode?: string; size?: string; timeout?: number } = {},
) {
  await page.goto('./?debug');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  if (opts.mode) await page.getByRole('button', { name: opts.mode, exact: true }).click();
  await page.getByRole('button', { name: opts.size ?? String(opts.pieces ?? 12), exact: true }).click();
  if (opts.style) await page.getByRole('button', { name: opts.style, exact: true }).click();
  if (opts.rotation) await page.getByRole('button', { name: /^Oui/ }).click();
  const go = page.getByRole('button', { name: /Créer le (puzzle|taquin)/ });
  await expect(go).toBeEnabled();
  await go.click();
  if (opts.mode === 'Taquin' || opts.mode === 'Échange') await page.waitForFunction(() => (window as any).recolle?.tiles);
  else await waitForGame(page, opts.timeout);
}

/** Page coordinates of the middle of a free piece on the table. */
export function pieceCentre(page: Page, id: number): Promise<{ x: number; y: number }> {
  return page.evaluate((id) => {
    const { board, view } = (window as any).recolle;
    const rect = view.app.canvas.getBoundingClientRect();
    const p = board.def.pieces[id];
    const s = view.world.scale.x;
    // The middle of the piece's cell is always inside the piece; the sprite
    // turns around its box's centre, so the offset to the cell turns too.
    const ox = p.inside.x - p.bounds.x - p.bounds.w / 2;
    const oy = p.inside.y - p.bounds.y - p.bounds.h / 2;
    const a = (board.rot(id) * Math.PI) / 2;
    const cx = board.x(id) + p.bounds.w / 2 + ox * Math.cos(a) - oy * Math.sin(a);
    const cy = board.y(id) + p.bounds.h / 2 + ox * Math.sin(a) + oy * Math.cos(a);
    return { x: rect.left + view.world.x + cx * s, y: rect.top + view.world.y + cy * s };
  }, id);
}

/** A free, unrotated-or-not piece that nothing covers, to grab safely. */
export function topPiece(page: Page): Promise<number> {
  return page.evaluate(() => {
    const { view } = (window as any).recolle;
    const ids: number[] = view.pieceLayer.children.map((c: unknown) => view.spriteId.get(c)).reverse();
    return ids[0];
  });
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

export interface Move {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/**
 * Finds the next drag that solves one piece, in page coordinates: from a
 * point inside a free piece to where that point belongs on the board.
 * It goes through the debug hook, but the drag itself is a real pointer drag.
 */
export function nextMove(page: Page): Promise<Move | null> {
  return page.evaluate(() => {
    // Private members are reachable at runtime; this is test-only code.
    const { board, view } = (window as any).recolle;
    if (board.isComplete()) return null;
    view.fitView();
    const rect = view.app.canvas.getBoundingClientRect();
    const s = view.world.scale.x;
    const toPage = (wx: number, wy: number) => ({
      x: rect.left + view.world.x + wx * s,
      y: rect.top + view.world.y + wy * s,
    });
    const { pieces } = board.def;
    // Topmost free piece first, so nothing covers the point we grab.
    const order: number[] = view.pieceLayer.children.map((c: unknown) => view.spriteId.get(c)).reverse();
    for (const id of order) {
      const p = pieces[id];
      const homeX = p.inside.x;
      const homeY = p.inside.y;
      const nowX = homeX + board.x(id) - p.bounds.x;
      const nowY = homeY + board.y(id) - p.bounds.y;
      if (view.pieceAt({ x: nowX, y: nowY }) !== id) continue;
      return { from: toPage(nowX, nowY), to: toPage(homeX, homeY) };
    }
    throw new Error('No free piece can be grabbed');
  });
}

