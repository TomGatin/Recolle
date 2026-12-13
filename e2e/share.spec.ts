import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PHOTO } from './helpers';

test('a picture shared from another app opens the create screen', async ({ page }) => {
  await page.goto('./');
  // Wait for the service worker to control the page (it claims open pages once active).
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  // What Android does on "Share → Recolle": a form POST to the share target.
  const bytes = [...readFileSync(PHOTO)];
  await page.evaluate(async (bytes) => {
    const form = new FormData();
    form.append('image', new File([new Uint8Array(bytes)], 'Vacances.jpg', { type: 'image/jpeg' }));
    await fetch('./share-target', { method: 'POST', body: form });
  }, bytes);

  await page.goto('./?shared=1');
  await expect(page.getByRole('heading', { name: 'Nouveau puzzle' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Créer le puzzle/ })).toBeEnabled();
  expect(new URL(page.url()).search).toBe('');
});
