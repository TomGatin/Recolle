import { expect, test, type Page } from '@playwright/test';
import { createPuzzle, drag as dragTo, nextMove, waitForGame, type Move } from './helpers';

const drag = (page: Page, { from, to }: Move) => dragTo(page, from, to);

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

test('the timer counts real time, however many pieces are placed', async ({ page }) => {
  test.setTimeout(120_000);
  await createPuzzle(page);
  const seconds = async () => {
    const [m, s] = (await page.locator('.timer').textContent())!.split(':').map(Number);
    return m * 60 + s;
  };
  // The clock may have started while the game was loading: count from here.
  const start = await seconds();
  const t0 = Date.now();
  for (let k = 0; k < 8; k++) {
    const move = await nextMove(page);
    if (!move) break;
    await drag(page, move);
  }
  // Wait for the next tick of the timer, then compare with the wall clock.
  await page.waitForTimeout(1_100);
  const wall = (Date.now() - t0) / 1000;
  expect((await seconds()) - start).toBeLessThanOrEqual(Math.ceil(wall) + 1);
});
