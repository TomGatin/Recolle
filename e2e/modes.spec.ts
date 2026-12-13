import { expect, test } from '@playwright/test';
import { createPuzzle, drag, nextMove } from './helpers';

// Solving a whole puzzle by dragging is covered once, in play.spec.ts; here
// a few drags show that pieces of these shapes are grabbed and snap.
for (const style of ['Formes libres', "Nid d'abeille"]) {
  test(`pieces cut in "${style}" can be grabbed and snap into place`, async ({ page }) => {
    await createPuzzle(page, { style });
    for (let k = 0; k < 3; k++) {
      const move = (await nextMove(page))!;
      await drag(page, move.from, move.to);
    }
    // Each piece dropped on its spot is locked there.
    const placed = await page.evaluate(() => (window as any).recolle.board.state.locked.filter(Boolean).length);
    expect(placed).toBeGreaterThanOrEqual(3);
  });
}

test('a mystery puzzle has no model, and its card stays blurred until it is done', async ({ page }) => {
  await createPuzzle(page, { mode: 'Mystère' });
  await expect(page.getByRole('button', { name: 'Modèle' })).toBeHidden();
  await page.getByRole('button', { name: 'Retour' }).click();
  const card = page.locator('.card');
  await expect(card).toHaveClass(/mystery/);
  const thumb = card.locator('img.thumb, .tile-photo').first();
  expect(await thumb.evaluate((e) => getComputedStyle(e).filter)).toContain('blur');
});

test('a taquin slides tiles into the empty square, is saved, and can be won', async ({ page }) => {
  await createPuzzle(page, { mode: 'Taquin', size: 'Facile' });
  await expect(page.locator('.tile')).toHaveCount(9);
  // The empty square starts in the bottom-right corner: the tile above it can slide.
  const above = page.locator('.tile[data-cell="5"]');
  const tile = await above.getAttribute('data-tile');
  await above.click();
  await expect(page.locator(`.tile[data-tile="${tile}"]`)).toHaveAttribute('data-cell', '8');
  await expect(page.locator('.tiles-moves')).toHaveText('1 coup');
  // A tile away from the empty square does not move.
  await page.locator('.tile[data-cell="0"]').click();
  await expect(page.locator('.tiles-moves')).toHaveText('1 coup');

  await page.getByRole('button', { name: 'Retour' }).click();
  await page.locator('.card .open').click();
  await expect(page.locator('.tiles-moves')).toHaveText('1 coup');

  // One move from the end, then the last slide by touch.
  await page.evaluate(() => {
    const { tiles, layout } = (window as any).recolle;
    tiles.tiles.splice(0, 9, 0, 1, 2, 3, 4, 5, 6, 8, 7);
    layout();
  });
  await page.locator('.tile[data-cell="8"]').click();
  await expect(page.getByRole('heading', { name: 'Bravo !' })).toBeVisible();
  await expect(page.locator('.tiles-board')).toHaveClass(/solved/);
});

test('swap: touching two tiles exchanges them until the picture is whole', async ({ page }) => {
  await createPuzzle(page, { mode: 'Échange' });
  const n = await page.locator('.tile').count();
  expect(n).toBe(12);
  for (let k = 0; k < n; k++) {
    // The first tile not in its cell goes home: its cell number is its tile number.
    const wrong = page.locator('.tile:not(.home)').first();
    if (!(await wrong.count())) break;
    const target = await wrong.getAttribute('data-tile');
    await wrong.click();
    await expect(wrong).toHaveAttribute('aria-pressed', 'true');
    await page.locator(`.tile[data-cell="${target}"]`).click();
  }
  await expect(page.getByRole('heading', { name: 'Bravo !' })).toBeVisible();
  await page.getByRole('button', { name: 'Accueil' }).click();
  await expect(page.locator('.card .meta')).toContainText('Fini');
});
