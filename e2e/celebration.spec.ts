import { expect, test, type Page } from '@playwright/test';
import { createPuzzle, drag, nextMove, waitForGame } from './helpers';

test.use({ reducedMotion: 'no-preference' });

async function solve(page: Page) {
  for (let k = 0; k < 40; k++) {
    const move = await nextMove(page);
    if (!move) break;
    await drag(page, move.from, move.to);
  }
}

test('the end of a game throws confetti, plays the game again, then says Bravo', async ({ page }) => {
  // A whole game is played by hand: slow CI machines need more than 2 minutes.
  test.setTimeout(240_000);
  await createPuzzle(page);
  await solve(page);
  await expect(page.locator('.celebration')).toBeVisible();
  await expect(page.locator('canvas.confetti')).toBeAttached();
  // The replay takes the pieces apart again before putting them back.
  await page.waitForFunction(() => !(window as any).recolle.board.isComplete(), undefined, { timeout: 10_000 });
  await expect(page.locator('.win')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.celebration')).toBeHidden();
  expect(await page.evaluate(() => (window as any).recolle.board.isComplete())).toBe(true);
});

test('Passer skips straight to Bravo, with the puzzle whole and saved', async ({ page }) => {
  test.setTimeout(120_000);
  await createPuzzle(page);
  await solve(page);
  await page.getByRole('button', { name: 'Passer' }).click();
  await expect(page.locator('.win')).toBeVisible();
  expect(await page.evaluate(() => (window as any).recolle.board.isComplete())).toBe(true);
  await page.reload();
  await page.evaluate(() => delete (window as any).recolle);
  await page.locator('.card .open').click();
  await waitForGame(page);
  await expect(page.locator('.win')).toBeVisible();
  expect(await page.evaluate(() => (window as any).recolle.board.isComplete())).toBe(true);
});

test('sounds can be turned off, and stay off', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Apparence' }).click();
  await expect(page.getByRole('button', { name: 'Activés' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Coupés' }).click();
  await expect(page.getByRole('button', { name: 'Coupés' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await page.getByRole('button', { name: 'Apparence' }).click();
  await expect(page.getByRole('button', { name: 'Coupés' })).toHaveAttribute('aria-pressed', 'true');
});
