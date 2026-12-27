import { expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PHOTO, waitForGame } from './helpers';

/** Like Safari 16, which does not know imageOrientation: 'from-image'. */
const likeSafari16 = (page: Page) =>
  page.addInitScript(() => {
    const real = window.createImageBitmap.bind(window) as (...a: unknown[]) => Promise<ImageBitmap>;
    (window as any).createImageBitmap = (...args: any[]) =>
      args.at(-1)?.imageOrientation === 'from-image'
        ? Promise.reject(new TypeError('Type error'))
        : real(...args);
  });

/** The fixture photo with an EXIF tag saying it must be turned a quarter. */
function turnedPhoto(): Buffer {
  const jpg = readFileSync(PHOTO);
  const tiff = Buffer.from('4d4d002a00000008000101120003000000010006000000000000', 'hex');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, body.length + 2]);
  return Buffer.concat([jpg.subarray(0, 2), head, body, jpg.subarray(2)]);
}

const shapeOf = (page: Page) =>
  page.evaluate(() => {
    const { width, height } = (window as any).recolle.board.def.params;
    return width / height;
  });

async function play(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('./?debug');
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: /Créer le puzzle/ }).click();
  await waitForGame(page);
  return shapeOf(page);
}

test('a photo opens on Safari 16, turned upright', async ({ page }) => {
  await likeSafari16(page);
  const flat = await play(page, PHOTO);
  const turned = await play(page, { name: 'turned.jpg', mimeType: 'image/jpeg', buffer: turnedPhoto() });
  expect(flat).not.toBeCloseTo(1, 1);
  expect(turned).toBeCloseTo(1 / flat, 1);
});

test('20 taps on the title turn debug mode on, until it is turned off', async ({ page }) => {
  await likeSafari16(page);
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles({ name: 'secret.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('Impossible de lire cette image')).toBeVisible();
  await page.getByRole('button', { name: 'Retour' }).click();

  const title = page.getByRole('heading', { name: 'Recolle', exact: true });
  for (let i = 0; i < 19; i++) await title.tap();
  await expect(page.locator('.debug-dialog')).toHaveCount(0);
  await title.tap();
  const text = page.locator('.debug-dialog pre');
  await expect(text).toContainText('Image from-image : erreur, TypeError');
  // What failed before debug mode was on is there, without the file's name.
  await expect(text).toContainText('Image not readable');
  await expect(text).not.toContainText('secret');
  await page.getByRole('button', { name: 'Fermer' }).click();

  await page.reload();
  await page.getByRole('button', { name: 'Debug', exact: true }).click();
  await page.getByRole('button', { name: 'Désactiver' }).click();
  await expect(page.locator('.debug-btn')).toHaveCount(0);
  await page.reload();
  await expect(title).toBeVisible();
  await expect(page.locator('.debug-btn')).toHaveCount(0);
});
