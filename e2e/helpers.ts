import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const PHOTO = fileURLToPath(new URL('./fixtures/photo.jpg', import.meta.url));

/** Waits until a game is on screen and its debug hook is ready. */
export async function waitForGame(page: Page) {
  await page.waitForFunction(() => (window as any).recolle?.board, undefined, { timeout: 15_000 });
  await expect(page.locator('.loading')).toBeHidden();
}

/** Imports the fixture photo and creates a puzzle (12 pieces by default). */
export async function createPuzzle(page: Page, opts: { pieces?: number; rotation?: boolean } = {}) {
  await page.goto('./?debug');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.getByRole('button', { name: String(opts.pieces ?? 12), exact: true }).click();
  if (opts.rotation) await page.getByRole('button', { name: /^Oui/ }).click();
  const go = page.getByRole('button', { name: /Créer le puzzle/ });
  await expect(go).toBeEnabled();
  await go.click();
  await waitForGame(page);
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
    const ox = (p.col + 0.5) * board.def.pieceWidth - p.bounds.x - p.bounds.w / 2;
    const oy = (p.row + 0.5) * board.def.pieceHeight - p.bounds.y - p.bounds.h / 2;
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
