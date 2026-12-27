import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createPuzzle, drag, nextMove, PHOTO, waitForGame } from './helpers';

test('the create screen rates the picture and suggests a piece count', async ({ page }) => {
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(page.locator('.advice')).toContainText(/pièces conseillées/);
});

test('the adaptive cut makes a puzzle that loads', async ({ page }) => {
  await createPuzzle(page, { pieces: 24, style: "Selon l'image" });
  const n = await page.evaluate(() => (window as any).recolle.board.pieceCount);
  expect(n).toBeGreaterThanOrEqual(20);
});

test('La boîte can show only the pieces of one colour', async ({ page }) => {
  await createPuzzle(page);
  await page.getByRole('button', { name: 'Tout ranger' }).click();
  const swatches = page.locator('.swatch');
  expect(await swatches.count()).toBeGreaterThan(1);
  await swatches.first().click();
  await expect(swatches.first()).toHaveAttribute('aria-pressed', 'true');
  const shown = await page.evaluate(() => (window as any).recolle.view.trayShown.length);
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(12);
  await swatches.first().click();
  expect(await page.evaluate(() => (window as any).recolle.view.trayShown.length)).toBe(12);
});

test('a finished game can be watched again', async ({ page }) => {
  // A whole game is played by hand: slow CI machines need more than 2 minutes.
  test.setTimeout(240_000);
  await createPuzzle(page);
  for (let k = 0; k < 40; k++) {
    const move = await nextMove(page);
    if (!move) break;
    await drag(page, move.from, move.to);
  }
  await page.getByRole('button', { name: 'Revoir la partie' }).click();
  await page.waitForFunction(() => (window as any).recolle?.replay);
  // The film ends with the puzzle whole, as the game did.
  await page.waitForFunction(() => (window as any).recolle.replay.isComplete(), undefined, { timeout: 30_000 });
  await expect(page.locator('.replay-bar i')).toHaveAttribute('style', /width: 100%/);

  // The video waits for a tap, as Safari asks, then opens the share sheet.
  await page.evaluate(() => {
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: { files: File[] }) => {
        (window as any).shared = { size: d.files[0].size, tapped: navigator.userActivation.isActive };
      },
    });
  });
  await page.getByRole('button', { name: 'Enregistrer la vidéo' }).click();
  await page.getByRole('button', { name: 'Partager la vidéo' }).click({ timeout: 60_000 });
  const shared = await page.evaluate(() => (window as any).shared);
  expect(shared.tapped).toBe(true);
  expect(shared.size).toBeGreaterThan(1000);
});

test('a puzzle can be given as a PDF and opened by the person who gets it', async ({ page }) => {
  // No share sheet here: the gift is downloaded instead.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  await createPuzzle(page, { mode: 'Mystère' });
  await page.getByRole('button', { name: 'Offrir ce puzzle' }).click();
  await page.getByLabel(/Ton prénom/).fill('Tom');
  await page.getByLabel(/Un message/).fill('Joyeux anniversaire !');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  const got = await download;
  expect(got.suggestedFilename()).toBe('Un puzzle pour toi.pdf');
  const file = await got.path();
  expect(readFileSync(file!).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page.locator('.gift-note')).toContainText('téléchargements');

  // Someone else opens it: the puzzle starts straight away, with its words for the end.
  await page.goto('./?debug');
  await page.evaluate(() => indexedDB.deleteDatabase('recolle'));
  await page.reload();
  await page.locator('input[type=file]').setInputFiles({ name: 'Un puzzle pour toi.pdf', mimeType: 'application/pdf', buffer: readFileSync(file!) });
  await waitForGame(page);
  await expect(page.locator('.win-gift blockquote')).toHaveText('Joyeux anniversaire !');
  await expect(page.locator('.win-gift figcaption')).toHaveText('Tom');
  await expect(page.getByRole('button', { name: 'Modèle' })).toBeHidden();
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.locator('.card')).toHaveClass(/mystery/);
});
