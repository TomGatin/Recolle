import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const PHOTO = fileURLToPath(new URL('./fixtures/photo.jpg', import.meta.url));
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
  await page.goto('./?debug');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.getByRole('button', { name: '12', exact: true }).click();
  await page.getByRole('button', { name: /Créer le puzzle/ }).click();
  await page.waitForFunction(() => (window as any).recolle?.board, undefined, { timeout: 15_000 });

  const table = () => page.evaluate(() => (window as any).recolle.view.app.renderer.background.color.toNumber());
  expect(await table()).toBe(0x2e5a4b);
  await page.evaluate(() => (window as any).recolle.setTheme('labo'));
  expect(await table()).toBe(0xdde1e4);
});

test('the format follows the screen', async ({ page }, info) => {
  await page.goto('./');
  const layout = await page.evaluate(() => document.documentElement.dataset.layout);
  expect(layout).toBe(info.project.name);
});
