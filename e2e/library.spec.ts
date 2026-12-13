import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PHOTO, waitForGame } from './helpers';

const CATALOG = readFileSync(new URL('./fixtures/catalog.json', import.meta.url));
const IMAGE = readFileSync(PHOTO);

// Requests must reach the routes below, not the service worker.
test.use({ serviceWorkers: 'block' });

/** Serves a test catalog and answers every picture with the test photo, so nothing goes online. */
async function fakeLibrary(page: Page) {
  await page.route('**/catalog.json', (r) => r.fulfill({ body: CATALOG, contentType: 'application/json' }));
  await page.route('https://upload.wikimedia.org/**', (r) =>
    r.fulfill({ body: IMAGE, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }),
  );
}

test('a library picture becomes a puzzle with its credit', async ({ page }) => {
  await fakeLibrary(page);
  await page.goto('./?debug');
  await page.getByRole('button', { name: /Bibliothèque/ }).click();
  // Only the themes that have pictures are offered.
  await expect(page.locator('.theme-tab')).toHaveText(['Animaux', 'Tableaux']);
  await expect(page.locator('.picture')).toHaveCount(2);

  await page.getByRole('button', { name: 'Red fox, in the snow' }).click();
  await page.getByRole('button', { name: '12', exact: true }).click();
  await page.getByRole('button', { name: /Créer le puzzle/ }).click();
  await waitForGame(page);
  await expect(page.locator('.play .title')).toHaveText('Red fox');

  await page.getByRole('button', { name: "D'où vient l'image" }).click();
  await expect(page.locator('.credit-dialog')).toContainText('Image de Ana Test, sur Wikimedia Commons (CC BY-SA 4.0)');
  await expect(page.locator('.credit-dialog a').first()).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/User:Ana');
  await page.getByRole('button', { name: 'Fermer' }).click();

  // Back on the home screen, the puzzle is listed like any other.
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.locator('.running .card')).toHaveCount(1);
});

test('the puzzle of the day is the same all day and resumes', async ({ page }) => {
  await fakeLibrary(page);
  await page.goto('./?debug');
  const daily = page.locator('.daily');
  await expect(daily).toBeVisible();
  await expect(daily).toContainText('100 pièces');
  await daily.getByRole('button', { name: 'Jouer' }).click();
  await waitForGame(page);
  const first = await page.evaluate(() => (window as any).recolle.board.pieceCount as number);
  expect(first).toBeGreaterThanOrEqual(90);
  expect(first).toBeLessThanOrEqual(110);
  await expect(page.locator('.play .title')).toHaveText(/^Puzzle du /);

  await page.getByRole('button', { name: 'Retour' }).click();
  await page.evaluate(() => delete (window as any).recolle);
  await expect(daily.getByRole('button', { name: 'Continuer' })).toBeVisible();
  await daily.getByRole('button', { name: 'Continuer' }).click();
  await waitForGame(page);
  expect(await page.evaluate(() => (window as any).recolle.board.pieceCount)).toBe(first);
});

test('without internet, the library says so', async ({ page, context }) => {
  await fakeLibrary(page);
  await page.goto('./');
  const btn = page.locator('.library-btn');
  await expect(btn).toBeEnabled();
  await context.setOffline(true);
  await expect(btn).toBeDisabled();
  await expect(btn).toContainText('Disponible quand tu es connecté à internet');
  await context.setOffline(false);
  await expect(btn).toBeEnabled();
});

test('with no catalog, the home screen stays as it was', async ({ page }) => {
  await page.route('**/catalog.json', (r) => r.fulfill({ status: 404 }));
  await page.goto('./');
  await expect(page.locator('.new-btn').first()).toBeVisible();
  await expect(page.locator('.library-btn')).toBeHidden();
  await expect(page.locator('.daily')).toBeHidden();
});
