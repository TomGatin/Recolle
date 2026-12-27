import { expect, type Page, test } from '@playwright/test';
import { createPuzzle, drag, pieceCentre, topPiece } from './helpers';

const world = (page: Page) =>
  page.evaluate(() => {
    const { world } = (window as any).recolle.view;
    return { x: Math.round(world.x), y: Math.round(world.y), s: world.scale.x };
  });

/** An empty spot of the table: the middle of the board, before any piece is placed. */
async function boardMiddle(page: Page) {
  const b = await page.evaluate(() => {
    const r = (window as any).recolle.view.boardOnScreen();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  return b;
}

test('Tout sortir empties La boîte onto the table', async ({ page }) => {
  await createPuzzle(page);
  const out = page.getByRole('button', { name: 'Tout sortir' });
  await expect(out).toBeDisabled();
  await page.getByRole('button', { name: 'Tout ranger' }).click();
  await expect(page.locator('.tray-count')).toHaveText('12 pièces');
  // With a filter on, only the pieces shown come out: 10 edge pieces out of 12.
  await page.getByRole('button', { name: 'Bords' }).click();
  await out.click();
  await expect(page.locator('.tray-count')).toHaveText('2 pièces');
  await page.getByRole('button', { name: 'Bords' }).click();
  await out.click();
  await expect(page.locator('.tray-count')).toHaveText('vide');
  await expect(out).toBeDisabled();
});

test('with the view locked, the table stays still and pieces still move', async ({ page }) => {
  await createPuzzle(page);
  const from = await boardMiddle(page);
  const to = { x: from.x + 60, y: from.y + 40 };
  const start = await world(page);
  await drag(page, from, to);
  const moved = await world(page);
  expect(moved.x - start.x).toBe(60);

  await page.getByRole('button', { name: 'Bloquer la vue' }).click();
  await drag(page, from, to);
  await page.mouse.wheel(0, -300);
  expect(await world(page)).toEqual(moved);

  const id = await topPiece(page);
  const x = () => page.evaluate((id) => (window as any).recolle.board.x(id) as number, id);
  const before = await x();
  const at = await pieceCentre(page, id);
  await drag(page, at, { x: at.x + 30, y: at.y });
  expect(await x()).not.toBe(before);

  await page.getByRole('button', { name: 'Bloquer la vue' }).click();
  await drag(page, to, from);
  expect((await world(page)).x).toBe(moved.x - 60);
});

test('full screen leaves only the table, and comes back', async ({ page }) => {
  await createPuzzle(page);
  await page.getByRole('button', { name: 'Tout ranger' }).click();
  const small = (await page.locator('.stage').boundingBox())!;
  await page.getByRole('button', { name: 'Plein écran', exact: true }).click();
  await expect(page.locator('.panel')).toBeHidden();
  await expect(page.locator('.play .top')).toBeHidden();
  const size = page.viewportSize()!;
  await expect.poll(async () => (await page.locator('.stage').boundingBox())!.height).toBeGreaterThanOrEqual(size.height);

  // The lock is shared with the button among the tools.
  await page.getByRole('button', { name: 'Bloquer la vue' }).click();
  await page.getByRole('button', { name: 'Quitter le plein écran' }).click();
  await expect(page.locator('.panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bloquer la vue' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await page.locator('.stage').boundingBox())!.height).toBeCloseTo(small.height, 0);

  // La boîte still works after having been hidden.
  await expect(page.locator('.tray-count')).toHaveText('12 pièces');
  const slot = (await page.locator('.tray-slot').boundingBox())!;
  const table = (await page.locator('.stage').boundingBox())!;
  await expect.poll(() => page.evaluate(() => (window as any).recolle.view.trayRoot.visible)).toBe(true);
  await drag(page, { x: slot.x + 40, y: slot.y + 40 }, { x: table.x + table.width / 2, y: table.y + table.height / 2 });
  await expect(page.locator('.tray-count')).toHaveText('11 pièces');
});
