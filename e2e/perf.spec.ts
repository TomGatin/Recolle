import { expect, test } from '@playwright/test';
import { createPuzzle } from './helpers';

test.describe('on a tablet screen', () => {
  test.use({ screen: { width: 1280, height: 800 } });

  test('offers 2000 pieces', async ({ page }) => {
    await page.goto('./');
    await page.locator('input[type=file]').setInputFiles(new URL('./fixtures/photo.jpg', import.meta.url).pathname);
    await expect(page.getByRole('button', { name: '2000', exact: true })).toBeVisible();
  });
});

test('a phone screen stops at 1000 pieces', async ({ page }) => {
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles(new URL('./fixtures/photo.jpg', import.meta.url).pathname);
  await expect(page.getByRole('button', { name: '1000', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '2000', exact: true })).toHaveCount(0);
});

test('pieces are cut in a worker into a shared atlas', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  await createPuzzle(page, { pieces: 100 });
  const sources = await page.evaluate(() => {
    const { view } = (window as any).recolle;
    return new Set(view.sprites.map((s: any) => s.texture.source)).size;
  });
  expect(sources).toBe(1);
  expect(warnings.filter((w) => w.includes('worker'))).toEqual([]);
  await expect(page.locator('.fps')).toHaveText(/img\/s/);
});
