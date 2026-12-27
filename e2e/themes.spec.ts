import { expect, test } from '@playwright/test';
import { createPuzzle, PHOTO } from './helpers';
const theme = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.dataset.theme);

test('Carton is the default look', async ({ page }) => {
  await page.goto('./');
  expect(await theme(page)).toBe('carton');
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#C9AD86');
});

test('the chosen look applies at once and is kept after a restart', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Apparence' }).click();
  await expect(page.getByRole('radio', { name: /Carton/ })).toBeChecked();

  await page.getByRole('radio', { name: /Bois peint/ }).check();
  expect(await theme(page)).toBe('bois');

  await page.getByRole('button', { name: 'Retour' }).click();
  await page.reload();
  await expect(page.getByText('Nouveau puzzle')).toBeVisible();
  expect(await theme(page)).toBe('bois');
});

test('the game table follows a theme change mid-game', async ({ page }) => {
  await createPuzzle(page);

  // The page paints the table; the canvas draws the board with the theme's look.
  const table = () => page.locator('.stage').evaluate((e) => getComputedStyle(e).backgroundColor);
  const board = () => page.evaluate(() => (window as any).recolle.view.look.board.fill as number);
  expect(await table()).toBe('rgb(46, 90, 75)');
  expect(await board()).toBe(0x386a59);
  await page.evaluate(() => (window as any).recolle.setTheme('labo'));
  // The page's colours may change over a frame or two.
  await expect.poll(table).toBe('rgb(221, 225, 228)');
  await expect.poll(board).toBe(0xf3f4f6);
});

test('the format follows the screen', async ({ page }, info) => {
  await page.goto('./');
  const layout = await page.evaluate(() => document.documentElement.dataset.layout);
  expect(layout).toBe(info.project.name);
});

test('the previews keep their shape, and the pieces are not squashed', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Apparence' }).click();
  const box = (await page.locator('.theme-preview').first().boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1.5, 1);
});

test('in Bois peint, the cards are clean puzzle pieces', async ({ page }) => {
  await createPuzzle(page);
  await page.evaluate(() => (window as any).recolle.setTheme('bois'));
  await page.getByRole('button', { name: 'Retour' }).click();
  const piece = page.locator('.bois-piece').first();
  await expect(piece).toBeVisible();
  // Nothing may be painted around the piece's outline.
  expect(await piece.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  expect(await piece.evaluate((e) => getComputedStyle(e).boxShadow)).toBe('none');
});

test('the create button stays in reach on a low screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.getByRole('button', { name: "Selon l'image", exact: true }).click();
  await expect(page.getByRole('button', { name: /Créer le puzzle/ })).toBeInViewport({ ratio: 1 });
  // The last setting can still be reached above it.
  await page.getByRole('button', { name: /^Oui/ }).click();
});
