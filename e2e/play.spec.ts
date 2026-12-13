import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const PHOTO = fileURLToPath(new URL('./fixtures/photo.jpg', import.meta.url));

/** Waits until a game is on screen and its debug hook is ready. */
async function waitForGame(page: Page) {
  await page.waitForFunction(() => (window as any).recolle?.board, undefined, { timeout: 15_000 });
  await expect(page.locator('.loading')).toBeHidden();
}

/** Imports the fixture photo and creates a 12-piece puzzle. */
async function createPuzzle(page: Page) {
  await page.goto('./?debug');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.getByRole('button', { name: '12', exact: true }).click();
  const go = page.getByRole('button', { name: /Créer le puzzle/ });
  await expect(go).toBeEnabled();
  await go.click();
  await waitForGame(page);
}

interface Move {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/**
 * Finds the next drag that solves one piece, in page coordinates: from a
 * point inside a free piece to where that point belongs on the board.
 * It goes through the debug hook, but the drag itself is a real pointer drag.
 */
function nextMove(page: Page): Promise<Move | null> {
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
    const { pieceWidth: pw, pieceHeight: ph, pieces } = board.def;
    // Topmost free piece first, so nothing covers the point we grab.
    const order: number[] = view.pieceLayer.children.map((c: unknown) => view.spriteId.get(c)).reverse();
    for (const id of order) {
      const p = pieces[id];
      const homeX = (p.col + 0.5) * pw;
      const homeY = (p.row + 0.5) * ph;
      const nowX = homeX + board.x(id) - p.bounds.x;
      const nowY = homeY + board.y(id) - p.bounds.y;
      if (view.pieceAt({ x: nowX, y: nowY }) !== id) continue;
      return { from: toPage(nowX, nowY), to: toPage(homeX, homeY) };
    }
    throw new Error('No free piece can be grabbed');
  });
}

async function drag(page: Page, { from, to }: Move) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

const progress = (page: Page) => page.evaluate(() => (window as any).recolle.board.progress() as number);

test('a puzzle is created from a photo, solved by dragging, and saved', async ({ page }) => {
  // About 30 real drags with redraws: slow where WebGL runs in software (CI).
  test.setTimeout(120_000);
  await createPuzzle(page);

  // Solve half of it, then leave: the game must come back as it was.
  for (let k = 0; k < 6; k++) await drag(page, (await nextMove(page))!);
  const halfway = await progress(page);
  expect(halfway).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.locator('.card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.card .meta')).toContainText(`${Math.round(halfway * 100)}\u00a0%`);
  await page.evaluate(() => delete (window as any).recolle);
  await page.locator('.card .open').click();
  await waitForGame(page);
  expect(await progress(page)).toBeCloseTo(halfway);

  // Finish it.
  for (let k = 0; k < 40; k++) {
    const move = await nextMove(page);
    if (!move) break;
    await drag(page, move);
  }
  await expect(page.getByRole('heading', { name: 'Bravo !' })).toBeVisible();
  await expect(page.locator('.win-text')).toContainText('12 pièces');

  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.locator('.card .meta')).toContainText('Fini');
});

test('the home screen fits the screen without sideways scrolling', async ({ page }) => {
  await page.goto('./');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByText('Nouveau puzzle')).toBeVisible();
});
